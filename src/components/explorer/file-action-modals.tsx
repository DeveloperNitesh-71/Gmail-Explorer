"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FolderPlus, Loader2, X } from "lucide-react";
import type { ConnectedAccountSafe } from "@/types/database";
import type { ExplorerItem } from "@/lib/explorer/format";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export function NewFolderModal({
  open,
  onClose,
  accounts,
  defaultAccountId,
  parentFolderId,
}: {
  open: boolean;
  onClose: () => void;
  accounts: ConnectedAccountSafe[];
  defaultAccountId?: string;
  parentFolderId?: string;
}) {
  const router = useRouter();
  const [accountId, setAccountId] = React.useState(
    defaultAccountId ?? accounts[0]?.id ?? ""
  );
  const [name, setName] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/explorer/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId,
          parentFolderId,
          name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to create folder.");
        return;
      }
      setName("");
      onClose();
      router.refresh();
    } catch {
      setError("Network error creating folder.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New Folder"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-border-strong bg-surface shadow-2xl overflow-hidden"
      >
        <div className="h-11 px-4 border-b border-border-subtle bg-surface-alt flex items-center justify-between">
          <span className="text-sm font-semibold text-ink inline-flex items-center gap-2">
            <FolderPlus className="h-4 w-4 text-accent" />
            New Folder
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-7 w-7 rounded-md hover:bg-hover flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {!defaultAccountId && accounts.length > 1 ? (
            <div className="space-y-1">
              <Label htmlFor="nfAccount">Google Account</Label>
              <select
                id="nfAccount"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-ink"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.email}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="space-y-1">
            <Label htmlFor="nfName">Folder name</Label>
            <Input
              id="nfName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="New folder"
              autoFocus
              required
            />
          </div>

          {error ? (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          ) : null}
        </div>

        <div className="px-4 py-3 border-t border-border-subtle bg-surface-alt flex justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Create
          </Button>
        </div>
      </form>
    </div>
  );
}

export function RenameModal({
  item,
  onClose,
}: {
  item: ExplorerItem | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [newName, setNewName] = React.useState(item?.name ?? "");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (!item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/explorer/files/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: item.kind,
          action: "rename",
          newName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Rename failed.");
        return;
      }
      onClose();
      router.refresh();
    } catch {
      setError("Network error renaming item.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rename item"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-border-strong bg-surface shadow-2xl overflow-hidden"
      >
        <div className="h-11 px-4 border-b border-border-subtle bg-surface-alt flex items-center justify-between">
          <span className="text-sm font-semibold text-ink">Rename</span>
          <button
            type="button"
            onClick={onClose}
            className="h-7 w-7 rounded-md hover:bg-hover flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="renameInput">New name</Label>
            <Input
              id="renameInput"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              autoFocus
              required
            />
          </div>
          {error ? (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          ) : null}
        </div>

        <div className="px-4 py-3 border-t border-border-subtle bg-surface-alt flex justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Save
          </Button>
        </div>
      </form>
    </div>
  );
}

export function MoveOrCopyModal({
  state,
  onClose,
}: {
  state: { item: ExplorerItem; mode: "move" | "copy" } | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [folders, setFolders] = React.useState<
    Array<{ id: string; name: string; is_root: boolean; can_add_children: boolean }>
  >([]);
  const [targetFolderId, setTargetFolderId] = React.useState("");
  const [loadingFolders, setLoadingFolders] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!state) return;
    let cancelled = false;
    fetch(
      `/api/explorer/files?accountId=${encodeURIComponent(state.item.accountId)}`
    )
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const list = (data.folders ?? []) as Array<{
          id: string;
          name: string;
          is_root: boolean;
          can_add_children: boolean;
        }>;
        const eligible = list.filter(
          (f) => f.can_add_children && f.id !== state.item.id
        );
        setFolders(eligible);
        setTargetFolderId(eligible[0]?.id ?? "");
      })
      .catch(() => {
        if (!cancelled) setError("Failed to load folders.");
      })
      .finally(() => {
        if (!cancelled) setLoadingFolders(false);
      });
    return () => {
      cancelled = true;
    };
  }, [state]);

  if (!state) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetFolderId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/explorer/files/${state.item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: state.item.kind,
          action: state.mode,
          targetFolderId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Operation failed.");
        return;
      }
      onClose();
      router.refresh();
    } catch {
      setError("Network error updating item.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={state.mode === "move" ? "Move item" : "Copy item"}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-border-strong bg-surface shadow-2xl overflow-hidden"
      >
        <div className="h-11 px-4 border-b border-border-subtle bg-surface-alt flex items-center justify-between">
          <span className="text-sm font-semibold text-ink">
            {state.mode === "move" ? "Move to folder" : "Copy to folder"}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-7 w-7 rounded-md hover:bg-hover flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <p className="text-ink-secondary">
            Item: <strong className="text-ink">{state.item.name}</strong> (
            {state.item.accountEmail})
          </p>

          <div className="space-y-1">
            <Label htmlFor="destFolderSelect">Destination folder</Label>
            {loadingFolders ? (
              <div className="text-ink-muted py-2">Loading folders…</div>
            ) : (
              <select
                id="destFolderSelect"
                value={targetFolderId}
                onChange={(e) => setTargetFolderId(e.target.value)}
                required
                className="flex h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-ink"
              >
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.is_root ? "My Drive (Root)" : f.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {error ? (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          ) : null}
        </div>

        <div className="px-4 py-3 border-t border-border-subtle bg-surface-alt flex justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={saving || !targetFolderId}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {state.mode === "move" ? "Move" : "Copy"}
          </Button>
        </div>
      </form>
    </div>
  );
}
