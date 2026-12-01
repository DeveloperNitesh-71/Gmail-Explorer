"use client";

import { Download, X } from "lucide-react";
import type { AttachmentRecord } from "@/types/database";
import {
  formatBytes,
  formatDateShort,
  isSafePreviewMimeType,
} from "@/lib/explorer/format";
import { Button } from "@/components/ui/button";

export function isPreviewableAttachmentMime(mimeType: string): boolean {
  return isSafePreviewMimeType(mimeType);
}

export function AttachmentPreviewModal({
  attachment,
  accountEmail,
  onClose,
}: {
  attachment: AttachmentRecord | null;
  accountEmail?: string;
  onClose: () => void;
}) {
  if (!attachment) return null;

  const previewUrl = `/api/gmail/attachments/${attachment.id}?mode=preview`;
  const downloadUrl = `/api/gmail/attachments/${attachment.id}?mode=download`;
  const mime = attachment.mime_type.toLowerCase();

  const isImage = mime.startsWith("image/") && mime !== "image/svg+xml";
  const isVideo = mime.startsWith("video/");
  const isAudio = mime.startsWith("audio/");
  const isPdfOrText = mime === "application/pdf" || mime === "text/plain";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${attachment.filename}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] rounded-xl border border-border-strong bg-surface shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="h-12 px-4 border-b border-border-subtle bg-surface-alt flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink truncate">
              {attachment.filename}
            </h2>
            <p className="text-[11px] text-ink-muted truncate">
              {formatBytes(attachment.size_bytes)} ·{" "}
              {attachment.email_subject || "No subject"} ·{" "}
              {accountEmail || attachment.sender_email || "Gmail"} ·{" "}
              {formatDateShort(attachment.email_date)}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadUrl}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Close attachment preview"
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
              alt={attachment.filename}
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
              <p className="text-xs font-medium text-ink truncate">
                {attachment.filename}
              </p>
              <audio src={previewUrl} controls className="w-full" />
            </div>
          ) : isPdfOrText ? (
            <iframe
              src={previewUrl}
              title={attachment.filename}
              className="w-full h-[70vh] rounded-md border border-border-subtle bg-white"
            />
          ) : (
            <div className="text-center space-y-3 max-w-sm">
              <p className="text-xs text-ink-secondary">
                Inline preview is not supported for{" "}
                <code className="font-mono">{attachment.mime_type}</code>. Use
                Download to save this attachment safely.
              </p>
              <a
                href={downloadUrl}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover"
              >
                <Download className="h-3.5 w-3.5" />
                Download {attachment.filename}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
