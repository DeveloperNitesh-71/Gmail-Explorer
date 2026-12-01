"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function RootError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("[RootError]", error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-canvas p-6">
      <div className="max-w-md w-full rounded-xl border border-border-subtle bg-surface p-6 text-center space-y-4 shadow-sm">
        <div className="mx-auto h-11 w-11 rounded-full bg-danger/10 text-danger flex items-center justify-center">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h1 className="text-sm font-semibold text-ink">Application Error</h1>
          <p className="text-xs text-ink-secondary">
            {error instanceof Error && error.message
              ? error.message
              : "An unexpected error occurred."}
          </p>
        </div>
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-accent text-accent-fg text-xs font-medium hover:opacity-95 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-surface hover:bg-hover text-xs font-medium text-ink"
          >
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
