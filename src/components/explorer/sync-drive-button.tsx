"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function SyncDriveButton({
  accountId,
  label = "Sync Drive",
  size = "sm",
  variant = "secondary",
  className,
}: {
  accountId?: string;
  label?: string;
  size?: "sm" | "default";
  variant?: "default" | "secondary" | "outline" | "ghost";
  className?: string;
}) {
  const router = useRouter();
  const [syncing, setSyncing] = React.useState(false);
  const [note, setNote] = React.useState<string | null>(null);

  const handleSync = async () => {
    setSyncing(true);
    setNote(null);

    try {
      const res = await fetch("/api/sync/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(accountId ? { accountId } : {}),
      });
      const data = await res.json();

      if (!res.ok) {
        setNote(data.error ?? "Drive sync failed.");
      } else {
        const results = (data.results ?? []) as Array<{
          ok: boolean;
          mode?: string;
          itemsProcessed?: number;
          error?: string;
        }>;
        const okCount = results.filter((r) => r.ok).length;
        const totalItems = results.reduce(
          (acc, r) => acc + (r.itemsProcessed ?? 0),
          0
        );
        if (okCount === 0 && results[0]?.error) {
          setNote(results[0].error);
        } else {
          setNote(`Synced ${totalItems} item${totalItems === 1 ? "" : "s"}`);
          router.refresh();
        }
      }
    } catch {
      setNote("Network error triggering Drive sync.");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-2">
      <Button
        type="button"
        size={size}
        variant={variant}
        disabled={syncing}
        onClick={handleSync}
        className={className}
      >
        <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
        <span>{syncing ? "Syncing…" : label}</span>
      </Button>
      {note ? <span className="text-[11px] text-ink-muted">{note}</span> : null}
    </div>
  );
}
