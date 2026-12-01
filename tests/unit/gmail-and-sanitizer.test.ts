import { describe, expect, it } from "vitest";
import {
  buildRawMimeEmail,
  classifyAttachmentCategory,
  decodeBase64Url,
  encodeBase64Url,
  parseAddressList,
  parseGmailApiMessage,
} from "@/lib/google/gmail";
import {
  sanitizeEmailHtml,
  wrapEmailInSandboxDocument,
} from "@/lib/security/html-sanitizer";

describe("Safe HTML Email Sanitizer", () => {
  it("strips scripts, event handlers, javascript URIs, and blocks remote images by default", () => {
    const dirty = `
      <div>
        <script>alert("xss")</script>
        <iframe src="https://evil.example"></iframe>
        <p onclick="steal()">Hello <a href="javascript:alert(1)">bad</a> <a href="https://example.com">good</a></p>
        <img src="https://tracker.example/pixel.png" alt="Tracking" />
      </div>
    `;

    const blocked = sanitizeEmailHtml(dirty, { allowRemoteImages: false });
    expect(blocked).not.toContain("<script");
    expect(blocked).not.toContain("<iframe");
    expect(blocked).not.toContain("onclick");
    expect(blocked).not.toContain("javascript:");
    expect(blocked).not.toContain("<img");
    expect(blocked).toContain('target="_blank"');
    expect(blocked).toContain('rel="noopener noreferrer nofollow"');
    expect(blocked).toContain("Tracking");

    const allowed = sanitizeEmailHtml(dirty, { allowRemoteImages: true });
    expect(allowed).toContain('<img src="https://tracker.example/pixel.png"');

    const wrapped = wrapEmailInSandboxDocument(blocked);
    expect(wrapped).toContain("<!DOCTYPE html>");
  });
});

describe("Gmail MIME Parsing & RFC 2822 Builder", () => {
  it("parses address lists accurately including quoted display names", () => {
    const parsed = parseAddressList(
      '"Doe, Jane" <jane@example.com>, bob@example.org'
    );
    expect(parsed).toEqual([
      { name: "Doe, Jane", email: "jane@example.com" },
      { name: null, email: "bob@example.org" },
    ]);
  });

  it("extracts Gmail metadata, labels, decoded bodies, and attachment pointers", () => {
    const parsed = parseGmailApiMessage({
      id: "msg-1",
      threadId: "thr-1",
      labelIds: ["INBOX", "UNREAD", "STARRED"],
      snippet: "Invoice attached",
      internalDate: "1796112000000",
      sizeEstimate: 12000,
      payload: {
        headers: [
          { name: "From", value: "Billing <billing@vendor.com>" },
          { name: "To", value: "me@gmail.com" },
          { name: "Subject", value: "Monthly Invoice" },
        ],
        parts: [
          {
            partId: "0",
            mimeType: "text/plain",
            body: { data: encodeBase64Url("Hello world") },
          },
          {
            partId: "1",
            mimeType: "text/html",
            body: { data: encodeBase64Url("<p>Hello world</p>") },
          },
          {
            partId: "2",
            mimeType: "application/pdf",
            filename: "invoice.pdf",
            body: { attachmentId: "att-xyz", size: 4096 },
          },
        ],
      },
    });

    expect(parsed.subject).toBe("Monthly Invoice");
    expect(parsed.fromEmail).toBe("billing@vendor.com");
    expect(parsed.isRead).toBe(false);
    expect(parsed.isStarred).toBe(true);
    expect(parsed.textBody).toBe("Hello world");
    expect(parsed.htmlBody).toBe("<p>Hello world</p>");
    expect(parsed.hasAttachments).toBe(true);
    expect(parsed.attachments).toHaveLength(1);
    expect(parsed.attachments[0]).toMatchObject({
      attachmentId: "att-xyz",
      filename: "invoice.pdf",
      category: "pdf",
      sizeBytes: 4096,
    });
  });

  it("builds valid base64url RFC 2822 emails and classifies attachments", () => {
    const raw = buildRawMimeEmail({
      from: "sender@gmail.com",
      to: "dest@example.com",
      subject: "Re: Status",
      bodyText: "Looks good!",
      inReplyTo: "<orig@example.com>",
      references: "<orig@example.com>",
    });

    const decoded = decodeBase64Url(raw);
    expect(decoded).toContain("From: sender@gmail.com");
    expect(decoded).toContain("To: dest@example.com");
    expect(decoded).toContain("In-Reply-To: <orig@example.com>");

    expect(classifyAttachmentCategory("application/zip", "bundle.zip")).toBe(
      "archive"
    );
    expect(
      classifyAttachmentCategory(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "spec.docx"
      )
    ).toBe("document");
  });
});
