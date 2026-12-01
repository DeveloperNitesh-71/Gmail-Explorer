import Link from "next/link";
import { FileQuestion, Home } from "lucide-react";

export default function ExplorerNotFound() {
  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-xl border border-border-subtle bg-surface p-6 text-center space-y-4 shadow-sm">
        <div className="mx-auto h-11 w-11 rounded-full bg-surface-alt border border-border-subtle text-ink-muted flex items-center justify-center">
          <FileQuestion className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h1 className="text-sm font-semibold text-ink">Location not found</h1>
          <p className="text-xs text-ink-secondary">
            The requested folder, file, or workspace route could not be found or
            is no longer accessible.
          </p>
        </div>
        <Link
          href="/home"
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-accent text-accent-fg text-xs font-medium hover:opacity-95"
        >
          <Home className="h-3.5 w-3.5" />
          Return to Home
        </Link>
      </div>
    </div>
  );
}
