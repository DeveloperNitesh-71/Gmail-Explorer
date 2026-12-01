"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  HardDrive,
  Link2,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import type { VirtualDriveSummary } from "@/lib/explorer/queries";
import {
  formatAvailableStorage,
  formatDateShort,
  formatStorageBytes,
} from "@/lib/explorer/format";
import { SyncDriveButton } from "@/components/explorer/sync-drive-button";
import { DriveStorageBar } from "@/components/explorer/drive-storage-bar";
import { Badge, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function getStatusBadgeVariant(status: string) {
  switch (status) {
    case "active":
      return "success" as const;
    case "syncing":
      return "accent" as const;
    case "needs_reauth":
    case "revoked":
    case "error":
      return "danger" as const;
    default:
      return "neutral" as const;
  }
}

function summarizeCapabilities(scopes: string[]): string[] {
  const badges: string[] = [];
  if (scopes.some((s) => s.includes("drive"))) badges.push("Drive");
  if (scopes.some((s) => s.includes("gmail"))) badges.push("Gmail");
  if (scopes.some((s) => s.includes("photospicker"))) badges.push("Photos Picker");
  return badges;
}

const ERROR_MESSAGES: Record<string, string> = {
  oauth_denied: "Google authorization was cancelled.",
  access_denied: "Google authorization was cancelled.",
  invalid_callback: "Invalid OAuth callback parameters received from Google.",
  invalid_state_binding:
    "OAuth session binding could not be verified. Please try connecting again.",
  expired_or_used_state:
    "The OAuth authorization request expired or was already used. Please try again.",
  account_mismatch:
    "The Google account selected during reauthorization did not match the target account.",
  missing_refresh_token:
    "Google did not return a refresh token. Please remove prior app access in your Google Account settings and reconnect.",
  token_exchange_failed:
    "Failed to exchange the Google authorization code. Check your GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and redirect URI.",
  account_save_failed: "Unable to save the connected Google account.",
};

export function AccountsManager({
  drives,
  oauthConfigured,
}: {
  drives: VirtualDriveSummary[];
  oauthConfigured: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [editingLabelId, setEditingLabelId] = React.useState<string | null>(
    null
  );
  const [labelDraft, setLabelDraft] = React.useState("");
  const [confirmDisconnectId, setConfirmDisconnectId] = React.useState<
    string | null
  >(null);

  const connectedParam = searchParams.get("connected");
  const errorParam = searchParams.get("error");

  const startGoogleOAuth = async (reconnectAccountId?: string) => {
    setFeedback(null);
    setBusyKey(reconnectAccountId ? `reauth:${reconnectAccountId}` : "connect");

    try {
      const res = await fetch("/api/google/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          reconnectAccountId ? { reconnectAccountId } : {}
        ),
      });
      const data = await res.json();
      if (!res.ok || !data.authorizationUrl) {
        setFeedback({
          type: "error",
          text: data.error ?? "Failed to start Google OAuth flow.",
        });
        setBusyKey(null);
        return;
      }
      window.location.assign(data.authorizationUrl);
    } catch {
      setFeedback({
        type: "error",
        text: "Network error starting Google OAuth flow.",
      });
      setBusyKey(null);
    }
  };

  const handleRefreshQuota = async (accountId: string) => {
    setFeedback(null);
    setBusyKey(`quota:${accountId}`);
    try {
      const res = await fetch(`/api/google/accounts/${accountId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh_quota" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error ?? "Could not refresh storage quota.",
        });
      } else {
        setFeedback({
          type: "success",
          text: "Storage quota refreshed from Google Drive.",
        });
        router.refresh();
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while refreshing quota.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveLabel = async (accountId: string) => {
    setFeedback(null);
    setBusyKey(`label:${accountId}`);
    try {
      const res = await fetch(`/api/google/accounts/${accountId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountLabel: labelDraft }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error ?? "Failed to update account label.",
        });
      } else {
        setEditingLabelId(null);
        router.refresh();
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Network error updating account label.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDisconnect = async (accountId: string) => {
    setFeedback(null);
    setBusyKey(`delete:${accountId}`);
    try {
      const res = await fetch(`/api/google/accounts/${accountId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error ?? "Failed to disconnect Google account.",
        });
      } else {
        setConfirmDisconnectId(null);
        setFeedback({
          type: "success",
          text: data.revokedAtGoogle
            ? "Account disconnected and OAuth token revoked with Google."
            : "Account disconnected and local synchronized data removed.",
        });
        router.refresh();
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Network error disconnecting account.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const urlBanner =
    connectedParam === "1"
      ? {
          type: "success" as const,
          text: "Google account connected securely. Encrypted refresh token stored server-side.",
        }
      : errorParam
        ? {
            type: "error" as const,
            text:
              ERROR_MESSAGES[errorParam] ??
              `Google connection failed (${errorParam}).`,
          }
        : null;

  const activeBanner = feedback ?? urlBanner;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            Connected Accounts
          </h1>
          <p className="text-xs text-ink-secondary">
            Connect multiple Google accounts using OAuth 2.0 PKCE. Refresh
            tokens are encrypted with AES-256-GCM and never leave the server.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => startGoogleOAuth()}
          disabled={!oauthConfigured || busyKey !== null}
          title={
            oauthConfigured
              ? "Connect a new Google account"
              : "Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local"
          }
          className="self-start sm:self-auto"
        >
          {busyKey === "connect" ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Redirecting to Google…
            </>
          ) : (
            <>
              <Link2 className="h-4 w-4" />
              Connect Google Account
            </>
          )}
        </Button>
      </div>

      {!oauthConfigured ? (
        <Card className="p-3.5 border-amber-500/30 bg-amber-500/10 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium">
              Google OAuth client credentials are not set in `.env.local` yet.
            </p>
            <p>
              Add <code className="font-mono">GOOGLE_CLIENT_ID</code> and{" "}
              <code className="font-mono">GOOGLE_CLIENT_SECRET</code> from
              Google Cloud Console (with authorized redirect URI{" "}
              <code className="font-mono">
                http://localhost:3000/api/google/callback
              </code>
              ) and restart the server to connect live Google accounts.
            </p>
          </div>
        </Card>
      ) : null}

      {activeBanner ? (
        <div
          role={activeBanner.type === "error" ? "alert" : "status"}
          className={
            activeBanner.type === "error"
              ? "flex items-start gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
              : "flex items-start gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300"
          }
        >
          {activeBanner.type === "error" ? (
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          )}
          <span>{activeBanner.text}</span>
        </div>
      ) : null}

      {drives.length === 0 ? (
        <Card className="p-10 flex flex-col items-center justify-center text-center space-y-3">
          <div className="h-12 w-12 rounded-xl border border-border-subtle bg-surface-alt flex items-center justify-center text-ink-muted">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div className="max-w-md space-y-1">
            <h2 className="text-sm font-semibold text-ink">
              No Google accounts connected
            </h2>
            <p className="text-xs text-ink-secondary leading-relaxed">
              Connect one or more Google accounts to mount each Drive in This PC
              and access Gmail, attachments, and Google Photos Picker media from
              a single Explorer workspace.
            </p>
          </div>
          {oauthConfigured ? (
            <Button
              type="button"
              onClick={() => startGoogleOAuth()}
              disabled={busyKey !== null}
            >
              <Link2 className="h-4 w-4" />
              Connect your first Google account
            </Button>
          ) : null}
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {drives.map(({ account, storage }) => {
            const capabilities = summarizeCapabilities(account.granted_scopes);
            const used = storage?.total_used_bytes ?? 0;
            const limit = storage?.total_limit_bytes ?? null;
            const available = storage?.available_bytes ?? null;
            const percent =
              limit && limit > 0
                ? Math.min(100, Math.round((used / limit) * 100))
                : 0;
            const initials = (account.display_name || account.email)
              .slice(0, 2)
              .toUpperCase();

            return (
              <Card key={account.id} className="p-4 space-y-4">
                {/* Identity Row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {account.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={account.avatar_url}
                        alt={account.display_name || account.email}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded-full border border-border-subtle object-cover shrink-0"
                      />
                    ) : (
                      <div className="h-11 w-11 rounded-full bg-accent/15 text-accent border border-accent/25 flex items-center justify-center text-xs font-semibold shrink-0">
                        {initials}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-ink truncate">
                          {account.display_name || account.email}
                        </p>
                        {account.account_label ? (
                          <Badge variant="accent">
                            {account.account_label}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-ink-secondary truncate">
                        {account.email}
                      </p>
                      <p className="text-[11px] font-mono text-ink-muted truncate">
                        ID: {account.id.slice(0, 8)} · Google sub:{" "}
                        {account.google_user_id.slice(0, 8)}…
                      </p>
                    </div>
                  </div>

                  <Badge variant={getStatusBadgeVariant(account.status)}>
                    {account.status}
                  </Badge>
                </div>

                {/* Custom Label Editor */}
                {editingLabelId === account.id ? (
                  <div className="flex items-center gap-2">
                    <Input
                      value={labelDraft}
                      onChange={(e) => setLabelDraft(e.target.value)}
                      placeholder="Label (e.g. Work, Personal)"
                      maxLength={50}
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleSaveLabel(account.id)}
                      disabled={busyKey === `label:${account.id}`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Save
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditingLabelId(null)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : null}

                {account.last_error_message ? (
                  <div className="rounded-md border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    {account.last_error_message}
                  </div>
                ) : null}

                {/* Storage Quota Block */}
                <div className="rounded-lg border border-border-subtle bg-surface-alt p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                      <HardDrive className="h-3.5 w-3.5 text-accent" />
                      Storage
                    </span>
                    <span className="text-ink-secondary">
                      {storage
                        ? storage.is_unlimited
                          ? `${formatStorageBytes(used)} used · Unlimited`
                          : `${formatStorageBytes(used)} of ${formatStorageBytes(limit)} (${percent}%)`
                        : "Quota not fetched yet"}
                    </span>
                  </div>

                  <DriveStorageBar
                    usedBytes={used}
                    limitBytes={storage?.is_unlimited ? null : limit}
                  />

                  <div className="flex items-center justify-between text-[11px] text-ink-muted">
                    <span>
                      Drive usage:{" "}
                      {storage ? formatStorageBytes(storage.drive_used_bytes) : "—"}
                    </span>
                    <span>
                      Available:{" "}
                      {storage
                        ? storage.is_unlimited
                          ? "Unlimited"
                          : formatAvailableStorage(available, limit)
                        : "—"}
                    </span>
                  </div>
                </div>

                {/* Sync & Scope Metadata */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {capabilities.length > 0 ? (
                      capabilities.map((cap) => (
                        <Badge key={cap}>{cap}</Badge>
                      ))
                    ) : (
                      <Badge>Basic Profile</Badge>
                    )}
                  </div>
                  <span>
                    Drive synced: {formatDateShort(account.last_drive_sync_at)} ·
                    Quota: {formatDateShort(account.last_quota_sync_at)}
                  </span>
                </div>

                {/* Action Bar */}
                <div className="pt-2 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SyncDriveButton accountId={account.id} label="Sync Drive" />

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => handleRefreshQuota(account.id)}
                      disabled={busyKey !== null}
                    >
                      <RefreshCw
                        className={
                          busyKey === `quota:${account.id}`
                            ? "h-3.5 w-3.5 animate-spin"
                            : "h-3.5 w-3.5"
                        }
                      />
                      Refresh Quota
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditingLabelId(account.id);
                        setLabelDraft(account.account_label ?? "");
                      }}
                      disabled={busyKey !== null}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Label
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => startGoogleOAuth(account.id)}
                      disabled={!oauthConfigured || busyKey !== null}
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Reauthorize
                    </Button>
                  </div>

                  {confirmDisconnectId === account.id ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => handleDisconnect(account.id)}
                        disabled={busyKey !== null}
                      >
                        {busyKey === `delete:${account.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Confirm Disconnect
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDisconnectId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-red-600 dark:text-red-400 hover:bg-red-500/10"
                      onClick={() => setConfirmDisconnectId(account.id)}
                      disabled={busyKey !== null}
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      Disconnect
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
