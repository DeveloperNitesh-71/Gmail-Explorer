"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RotateCw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type { ConnectedAccountSafe } from "@/types/database";
import { formatAvailableStorage, formatStorageBytes } from "@/lib/explorer/format";
import { Button } from "@/components/ui/button";

interface FolderOption {
  id: string;
  name: string;
  is_root: boolean;
  can_add_children: boolean;
}

interface UploadQueueItem {
  id: string;
  file: File;
  progress: number;
  status: "pending" | "uploading" | "done" | "error";
  destinationEmail?: string;
  error?: string;
}

export function UploadModal({
  open,
  onClose,
  accounts,
  defaultAccountId,
  defaultFolderId,
}: {
  open: boolean;
  onClose: () => void;
  accounts: ConnectedAccountSafe[];
  defaultAccountId?: string;
  defaultFolderId?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = React.useState<"auto" | "manual">(
    defaultAccountId ? "manual" : "auto"
  );
  const [manualAccountId, setManualAccountId] = React.useState(
    defaultAccountId ?? accounts[0]?.id ?? ""
  );
  const [folders, setFolders] = React.useState<FolderOption[]>([]);
  const [targetFolderId, setTargetFolderId] = React.useState(
    defaultFolderId ?? ""
  );
  const [queue, setQueue] = React.useState<UploadQueueItem[]>([]);
  const [planInfo, setPlanInfo] = React.useState<{
    accountId: string;
    email: string;
    availableBytes: number | null;
    isUnlimited: boolean;
    reason: string;
  } | null>(null);
  const [planError, setPlanError] = React.useState<string | null>(null);
  const [uploadingAny, setUploadingAny] = React.useState(false);

  React.useEffect(() => {
    if (!open || mode !== "manual" || !manualAccountId) return;
    let cancelled = false;
    fetch(`/api/explorer/files?accountId=${encodeURIComponent(manualAccountId)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.folders)) {
          setFolders(data.folders as FolderOption[]);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, mode, manualAccountId]);

  const computePlan = React.useCallback(
    async (totalBytes: number, activeMode: "auto" | "manual", acctId: string) => {
      setPlanError(null);
      try {
        const res = await fetch("/api/explorer/upload/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileSizeBytes: totalBytes,
            mode: activeMode,
            ...(activeMode === "manual" ? { accountId: acctId } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.plan) {
          setPlanInfo(null);
          setPlanError(data.error ?? "No eligible destination account.");
          return;
        }
        setPlanInfo({
          accountId: data.plan.account.accountId,
          email: data.plan.account.email,
          availableBytes: data.plan.account.availableBytes,
          isUnlimited: data.plan.account.isUnlimited,
          reason: data.plan.reason,
        });
      } catch {
        setPlanError("Unable to verify upload destination quota.");
      }
    },
    []
  );

  const handleFilesChosen = (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    const entries: UploadQueueItem[] = Array.from(filesList).map((file, idx) => ({
      id: `${file.name}-${file.size}-${idx}-${Date.now()}`,
      file,
      progress: 0,
      status: "pending",
    }));
    setQueue(entries);
    const maxFileSize = Math.max(...entries.map((e) => e.file.size));
    void computePlan(maxFileSize, mode, manualAccountId);
  };

  const uploadSingleItem = (item: UploadQueueItem): Promise<void> => {
    return new Promise((resolve) => {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? { ...q, status: "uploading", progress: 0, error: undefined }
            : q
        )
      );

      const form = new FormData();
      form.append("file", item.file);
      form.append("mode", mode);
      if (mode === "manual") {
        form.append("accountId", manualAccountId);
        if (targetFolderId) {
          form.append("folderId", targetFolderId);
        }
      }

      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/explorer/upload");

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const pct = Math.round((ev.loaded / ev.total) * 100);
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q))
          );
        }
      };

      xhr.onload = () => {
        try {
          const resData = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300) {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: "done",
                      progress: 100,
                      destinationEmail: resData.destinationEmail,
                    }
                  : q
              )
            );
          } else {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id
                  ? {
                      ...q,
                      status: "error",
                      error: resData.error ?? `Upload failed (${xhr.status})`,
                    }
                  : q
              )
            );
          }
        } catch {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: "error", error: "Invalid server response." }
                : q
            )
          );
        }
        resolve();
      };

      xhr.onerror = () => {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: "error", error: "Network error during upload." }
              : q
          )
        );
        resolve();
      };

      xhr.send(form);
    });
  };

  const handleStartUpload = async () => {
    const pendingItems = queue.filter(
      (q) => q.status === "pending" || q.status === "error"
    );
    if (pendingItems.length === 0 || planError) return;

    setUploadingAny(true);
    for (const item of pendingItems) {
      await uploadSingleItem(item);
    }
    setUploadingAny(false);
    router.refresh();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Intelligent Upload"
      onClick={() => {
        if (!uploadingAny) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-border-strong bg-surface shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="h-11 px-4 border-b border-border-subtle bg-surface-alt flex items-center justify-between">
          <span className="text-sm font-semibold text-ink inline-flex items-center gap-2">
            <Upload className="h-4 w-4 text-accent" />
            Upload Files to Cloud Drive
          </span>
          <button
            type="button"
            disabled={uploadingAny}
            onClick={onClose}
            aria-label="Close upload dialog"
            className="h-7 w-7 rounded-md hover:bg-hover flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          {/* Strategy Selector */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={uploadingAny}
              onClick={() => {
                setMode("auto");
                const maxSz = queue.length
                  ? Math.max(...queue.map((q) => q.file.size))
                  : 1;
                void computePlan(maxSz, "auto", manualAccountId);
              }}
              className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                mode === "auto"
                  ? "border-accent bg-selected"
                  : "border-border-subtle bg-surface-alt hover:bg-hover"
              }`}
            >
              <div className="font-semibold text-ink inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-accent" />
                Auto-Select Best Account
              </div>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Picks the eligible account with the most free space.
              </p>
            </button>

            <button
              type="button"
              disabled={uploadingAny}
              onClick={() => {
                setMode("manual");
                const maxSz = queue.length
                  ? Math.max(...queue.map((q) => q.file.size))
                  : 1;
                void computePlan(maxSz, "manual", manualAccountId);
              }}
              className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                mode === "manual"
                  ? "border-accent bg-selected"
                  : "border-border-subtle bg-surface-alt hover:bg-hover"
              }`}
            >
              <div className="font-semibold text-ink">Manual Destination</div>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Choose the exact Google account and folder.
              </p>
            </button>
          </div>

          {mode === "manual" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="font-medium text-ink-secondary">
                  Google Account
                </label>
                <select
                  value={manualAccountId}
                  disabled={uploadingAny}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setManualAccountId(nextId);
                    setTargetFolderId("");
                    const maxSz = queue.length
                      ? Math.max(...queue.map((q) => q.file.size))
                      : 1;
                    void computePlan(maxSz, "manual", nextId);
                  }}
                  className="flex h-8 w-full rounded-md border border-border-strong bg-surface px-2.5 text-xs text-ink"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.account_label
                        ? `${acc.account_label} (${acc.email})`
                        : acc.email}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-medium text-ink-secondary">
                  Destination Folder
                </label>
                <select
                  value={targetFolderId}
                  disabled={uploadingAny}
                  onChange={(e) => setTargetFolderId(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-border-strong bg-surface px-2.5 text-xs text-ink"
                >
                  <option value="">My Drive (Root)</option>
                  {folders
                    .filter((f) => !f.is_root && f.can_add_children)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          ) : null}

          {/* File Input */}
          <label className="block rounded-lg border border-dashed border-border-strong bg-surface-alt p-5 text-center cursor-pointer hover:bg-hover transition-colors">
            <input
              type="file"
              multiple
              disabled={uploadingAny}
              onChange={(e) => handleFilesChosen(e.target.files)}
              className="hidden"
            />
            <Upload className="h-5 w-5 text-accent mx-auto mb-1.5" />
            <p className="font-medium text-ink">
              Click to select files (max 50 MB per file)
            </p>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Quota and permissions are verified live before transfer.
            </p>
          </label>

          {/* Verified Destination Banner */}
          {planInfo ? (
            <div className="rounded-md border border-accent/25 bg-selected px-3 py-2 text-ink">
              <span className="font-medium">Destination verified:</span>{" "}
              {planInfo.email} (
              {planInfo.isUnlimited
                ? "Unlimited quota"
                : `${formatAvailableStorage(planInfo.availableBytes)} free`}
              )
            </div>
          ) : null}

          {planError ? (
            <div className="rounded-md border border-red-500/25 bg-red-500/10 px-3 py-2 text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{planError}</span>
            </div>
          ) : null}

          {/* Upload Queue */}
          {queue.length > 0 ? (
            <ul className="max-h-48 overflow-y-auto space-y-2">
              {queue.map((item) => (
                <li
                  key={item.id}
                  className="rounded-md border border-border-subtle bg-surface-alt p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink truncate">
                      {item.file.name}
                    </span>
                    <span className="text-[11px] text-ink-muted whitespace-nowrap">
                      {formatStorageBytes(item.file.size)}
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-surface overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        item.status === "error"
                          ? "bg-red-500"
                          : item.status === "done"
                            ? "bg-emerald-500"
                            : "bg-accent"
                      }`}
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    {item.status === "done" ? (
                      <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        Uploaded to {item.destinationEmail}
                      </span>
                    ) : item.status === "error" ? (
                      <span className="text-red-600 dark:text-red-400 truncate">
                        {item.error}
                      </span>
                    ) : item.status === "uploading" ? (
                      <span className="text-accent">
                        Uploading… {item.progress}%
                      </span>
                    ) : (
                      <span className="text-ink-muted">Ready</span>
                    )}

                    {item.status === "error" && !uploadingAny ? (
                      <button
                        type="button"
                        onClick={() => void uploadSingleItem(item)}
                        className="inline-flex items-center gap-1 text-accent hover:underline cursor-pointer"
                      >
                        <RotateCw className="h-3 w-3" />
                        Retry
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="px-4 py-3 border-t border-border-subtle bg-surface-alt flex items-center justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={uploadingAny}
            onClick={onClose}
          >
            Close
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={
              uploadingAny ||
              Boolean(planError) ||
              queue.every((q) => q.status === "done")
            }
            onClick={handleStartUpload}
          >
            {uploadingAny ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Uploading…
              </>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" />
                Start Upload
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
