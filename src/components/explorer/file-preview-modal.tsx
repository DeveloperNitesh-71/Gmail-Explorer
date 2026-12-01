"use client";

import * as React from "react";
import { Download, ExternalLink, X } from "lucide-react";
import {
  GOOGLE_NATIVE_EXPORTS,
  formatBytes,
  getFriendlyFileType,
  type ExplorerItem,
} from "@/lib/explorer/format";
import { Button } from "@/components/ui/button";

export function FilePreviewModal({
  item,
  onClose,
}: {
  item: ExplorerItem | null;
  onClose: () => void;
}) {
  if (!item) return null;

  const previewUrl = `/api/explorer/files/${item.id}/content?mode=preview`;
  const downloadUrl = `/api/explorer/files/${item.id}/content?mode=download`;
  const exportTargets = item.isGoogleNative
    ? (GOOGLE_NATIVE_EXPORTS[item.mimeType] ?? [])
    : [];

  const isImage = item.mimeType.startsWith("image/") && item.mimeType !== "image/svg+xml";
  const isVideo = item.mimeType.startsWith("video/");
  const isAudio = item.mimeType.startsWith("audio/");
  const isPdfOrGoogleNative =
    item.mimeType === "application/pdf" ||
    item.mimeType === "text/plain" ||
    item.isGoogleNative;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${item.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] rounded-xl border border-border-strong bg-surface shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="h-12 px-4 border-b border-border-subtle bg-surface-alt flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink truncate">
              {item.name}
            </h2>
            <p className="text-[11px] text-ink-muted truncate">
              {getFriendlyFileType(item.mimeType, item.kind)} ·{" "}
              {item.isGoogleNative ? "Google Workspace" : formatBytes(item.sizeBytes)} ·{" "}
              {item.accountEmail}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {exportTargets.length > 0 ? (
              exportTargets.map((target) => (
                <a
                  key={target.mimeType}
                  href={`/api/explorer/files/${item.id}/content?mode=download&exportMime=${encodeURIComponent(target.mimeType)}`}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-border-strong bg-surface text-xs font-medium text-ink hover:bg-hover transition-colors"
                >
                  <Download className="h-3.5 w-3.5 text-accent" />
                  {target.label}
                </a>
              ))
            ) : item.canDownload !== false ? (
              <a
                href={downloadUrl}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            ) : null}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Close preview"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex-1 min-h-[340px] bg-canvas flex items-center justify-center overflow-auto p-4">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt={item.name}
              className="max-h-[72vh] max-w-full rounded-md object-contain shadow-sm"
            />
          ) : isVideo ? (
            <video
              src={previewUrl}
              controls
              className="max-h-[72vh] w-full max-w-3xl rounded-md bg-black"
            />
          ) : isAudio ? (
            <div className="w-full max-w-md p-6 rounded-xl border border-border-subtle bg-surface space-y-3 text-center">
              <p className="text-xs font-medium text-ink truncate">{item.name}</p>
              <audio src={previewUrl} controls className="w-full" />
            </div>
          ) : isPdfOrGoogleNative ? (
            <iframe
              src={previewUrl}
              title={item.name}
              className="w-full h-[70vh] rounded-md border border-border-subtle bg-white"
            />
          ) : (
            <div className="text-center space-y-3 max-w-sm">
              <p className="text-xs text-ink-secondary">
                Inline preview is not available for{" "}
                <code className="font-mono">{item.mimeType}</code>.
              </p>
              {item.canDownload !== false ? (
                <a
                  href={downloadUrl}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md border border-border-strong bg-surface text-xs font-medium text-ink hover:bg-hover"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Download file
                </a>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
