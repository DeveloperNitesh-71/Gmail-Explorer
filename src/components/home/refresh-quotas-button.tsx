"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Gauge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function RefreshQuotasButton() {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      await fetch("/api/storage/refresh", { method: "POST" });
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={handleRefresh}
      disabled={loading}
    >
      <Gauge className={cn("h-3.5 w-3.5", loading && "animate-pulse")} />
      <span>{loading ? "Checking quotas…" : "Refresh Quotas"}</span>
    </Button>
  );
}
