import { describe, expect, it } from "vitest";
import { isSafePreviewMimeType } from "@/lib/explorer/format";
import { classifyAttachmentCategory } from "@/lib/google/gmail";

describe("Gmail Attachment Security & Categorization", () => {
  it("allows safe media and document types for inline preview while blocking SVG/HTML/ZIP", () => {
    expect(isSafePreviewMimeType("image/png")).toBe(true);
    expect(isSafePreviewMimeType("image/jpeg")).toBe(true);
    expect(isSafePreviewMimeType("video/mp4")).toBe(true);
    expect(isSafePreviewMimeType("audio/mpeg")).toBe(true);
    expect(isSafePreviewMimeType("application/pdf")).toBe(true);
    expect(isSafePreviewMimeType("text/plain")).toBe(true);

    // Must force attachment download disposition for active/archive content
    expect(isSafePreviewMimeType("image/svg+xml")).toBe(false);
    expect(isSafePreviewMimeType("text/html")).toBe(false);
    expect(isSafePreviewMimeType("application/javascript")).toBe(false);
    expect(isSafePreviewMimeType("application/zip")).toBe(false);
  });

  it("categorizes attachments across all Explorer attachment tabs", () => {
    expect(classifyAttachmentCategory("image/webp", "pic.webp")).toBe("image");
    expect(classifyAttachmentCategory("video/quicktime", "clip.mov")).toBe("video");
    expect(classifyAttachmentCategory("application/pdf", "doc.pdf")).toBe("pdf");
    expect(classifyAttachmentCategory("text/csv", "report.csv")).toBe("document");
    expect(classifyAttachmentCategory("audio/ogg", "note.ogg")).toBe("audio");
    expect(classifyAttachmentCategory("application/x-7z-compressed", "a.7z")).toBe("archive");
    expect(classifyAttachmentCategory("application/octet-stream", "data.bin")).toBe("other");
  });
});
