import "server-only";
import type { AttachmentCategory, EmailAddressEntry } from "@/types/database";

export interface GmailHeader {
  name: string;
  value: string;
}

export interface GmailMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: {
    attachmentId?: string;
    size?: number;
    data?: string;
  };
  parts?: GmailMessagePart[];
}

export interface GmailApiMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  historyId?: string;
  internalDate?: string;
  sizeEstimate?: number;
  payload?: GmailMessagePart;
}

export interface ExtractedAttachmentMeta {
  partId: string;
  attachmentId: string;
  filename: string;
  mimeType: string;
  category: AttachmentCategory;
  sizeBytes: number;
  isInline: boolean;
  contentId: string | null;
}

export interface ParsedEmailSummary {
  gmailMessageId: string;
  gmailThreadId: string;
  subject: string;
  snippet: string;
  fromName: string | null;
  fromEmail: string;
  toAddresses: EmailAddressEntry[];
  ccAddresses: EmailAddressEntry[];
  bccAddresses: EmailAddressEntry[];
  labelIds: string[];
  isRead: boolean;
  isStarred: boolean;
  isImportant: boolean;
  isSent: boolean;
  isDraft: boolean;
  isSpam: boolean;
  isTrash: boolean;
  hasAttachments: boolean;
  sizeEstimate: number;
  internalDateIso: string;
  htmlBody: string | null;
  textBody: string | null;
  attachments: ExtractedAttachmentMeta[];
}

export class GmailApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "GmailApiError";
    this.status = status;
  }
}

export function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(`${normalized}${padding}`, "base64").toString("utf8");
}

export function encodeBase64Url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

export function classifyAttachmentCategory(
  mimeType: string,
  filename: string
): AttachmentCategory {
  const mime = mimeType.toLowerCase();
  const ext = filename.toLowerCase().split(".").pop() ?? "";

  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (
    mime.includes("zip") ||
    mime.includes("rar") ||
    mime.includes("7z") ||
    mime.includes("tar") ||
    mime.includes("gzip") ||
    ["zip", "rar", "7z", "tar", "gz"].includes(ext)
  ) {
    return "archive";
  }
  if (
    mime.includes("word") ||
    mime.includes("officedocument") ||
    mime.includes("ms-excel") ||
    mime.includes("ms-powerpoint") ||
    mime.startsWith("text/") ||
    ["doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "rtf"].includes(ext)
  ) {
    return "document";
  }
  return "other";
}

function splitTopLevelAddresses(raw: string): string[] {
  const results: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === "," && !inQuotes) {
      if (current.trim()) results.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) results.push(current.trim());
  return results;
}

export function parseAddressList(headerValue?: string | null): EmailAddressEntry[] {
  if (!headerValue) return [];
  const entries: EmailAddressEntry[] = [];

  for (const token of splitTopLevelAddresses(headerValue)) {
    const angleMatch = token.match(/^(.*)<([^>]+)>$/);
    if (angleMatch) {
      const rawName = angleMatch[1]?.trim().replace(/^["']|["']$/g, "") ?? "";
      const email = angleMatch[2]?.trim() ?? "";
      if (email) {
        entries.push({
          name: rawName || null,
          email,
        });
      }
    } else if (token.includes("@")) {
      entries.push({
        name: null,
        email: token.replace(/^["']|["']$/g, "").trim(),
      });
    }
  }

  return entries;
}

function getHeader(headers: GmailHeader[] | undefined, target: string): string | undefined {
  if (!headers) return undefined;
  const lower = target.toLowerCase();
  return headers.find((h) => h.name.toLowerCase() === lower)?.value;
}

function extractBodyAndAttachments(root?: GmailMessagePart): {
  htmlBody: string | null;
  textBody: string | null;
  attachments: ExtractedAttachmentMeta[];
} {
  let htmlBody: string | null = null;
  let textBody: string | null = null;
  const attachments: ExtractedAttachmentMeta[] = [];

  function walk(part?: GmailMessagePart) {
    if (!part) return;
    const mime = (part.mimeType ?? "").toLowerCase();
    const disposition = getHeader(part.headers, "content-disposition") ?? "";
    const contentIdRaw = getHeader(part.headers, "content-id") ?? null;
    const contentId = contentIdRaw ? contentIdRaw.replace(/^<|>$/g, "") : null;
    const isAttachmentPart = Boolean(part.body?.attachmentId && part.filename);

    if (isAttachmentPart) {
      const filename = part.filename || "attachment";
      const mimeType = part.mimeType || "application/octet-stream";
      attachments.push({
        partId: part.partId || String(attachments.length),
        attachmentId: part.body!.attachmentId!,
        filename,
        mimeType,
        category: classifyAttachmentCategory(mimeType, filename),
        sizeBytes: Number(part.body?.size ?? 0) || 0,
        isInline: disposition.toLowerCase().includes("inline"),
        contentId,
      });
    } else if (part.body?.data) {
      if (mime === "text/html" && !htmlBody) {
        htmlBody = decodeBase64Url(part.body.data);
      } else if (mime === "text/plain" && !textBody) {
        textBody = decodeBase64Url(part.body.data);
      }
    }

    if (part.parts?.length) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  }

  walk(root);
  return { htmlBody, textBody, attachments };
}

export function parseGmailApiMessage(msg: GmailApiMessage): ParsedEmailSummary {
  const headers = msg.payload?.headers;
  const fromEntries = parseAddressList(getHeader(headers, "From"));
  const from = fromEntries[0] ?? { name: null, email: "unknown@unknown" };
  const toAddresses = parseAddressList(getHeader(headers, "To"));
  const ccAddresses = parseAddressList(getHeader(headers, "Cc"));
  const bccAddresses = parseAddressList(getHeader(headers, "Bcc"));
  const subject = getHeader(headers, "Subject")?.trim() || "(No Subject)";
  const labelIds = msg.labelIds ?? [];

  const { htmlBody, textBody, attachments } = extractBodyAndAttachments(msg.payload);
  const internalMs = msg.internalDate ? Number(msg.internalDate) : Date.now();
  const internalDateIso = Number.isFinite(internalMs)
    ? new Date(internalMs).toISOString()
    : new Date().toISOString();

  return {
    gmailMessageId: msg.id,
    gmailThreadId: msg.threadId,
    subject,
    snippet: msg.snippet ?? "",
    fromName: from.name ?? null,
    fromEmail: from.email,
    toAddresses,
    ccAddresses,
    bccAddresses,
    labelIds,
    isRead: !labelIds.includes("UNREAD"),
    isStarred: labelIds.includes("STARRED"),
    isImportant: labelIds.includes("IMPORTANT"),
    isSent: labelIds.includes("SENT"),
    isDraft: labelIds.includes("DRAFT"),
    isSpam: labelIds.includes("SPAM"),
    isTrash: labelIds.includes("TRASH"),
    hasAttachments: attachments.some((a) => !a.isInline) || attachments.length > 0,
    sizeEstimate: Number(msg.sizeEstimate ?? 0) || 0,
    internalDateIso,
    htmlBody,
    textBody,
    attachments,
  };
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export function buildRawMimeEmail(params: {
  from: string;
  to: string;
  cc?: string;
  subject: string;
  bodyText: string;
  inReplyTo?: string;
  references?: string;
}): string {
  const encodedSubject = `=?UTF-8?B?${Buffer.from(sanitizeHeaderValue(params.subject), "utf8").toString("base64")}?=`;
  const lines = [
    `From: ${sanitizeHeaderValue(params.from)}`,
    `To: ${sanitizeHeaderValue(params.to)}`,
  ];

  if (params.cc?.trim()) {
    lines.push(`Cc: ${sanitizeHeaderValue(params.cc)}`);
  }
  if (params.inReplyTo?.trim()) {
    lines.push(`In-Reply-To: ${sanitizeHeaderValue(params.inReplyTo)}`);
  }
  if (params.references?.trim()) {
    lines.push(`References: ${sanitizeHeaderValue(params.references)}`);
  }

  lines.push(
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(params.bodyText, "utf8").toString("base64")
  );

  return encodeBase64Url(lines.join("\r\n"));
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchGmailWithRetry(
  url: string,
  accessToken: string,
  init: RequestInit = {},
  attempt = 0
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);

  const res = await fetch(url, { ...init, headers, cache: "no-store" });
  if (
    attempt < 3 &&
    (res.status === 429 || res.status === 500 || res.status === 502 || res.status === 503)
  ) {
    await sleep(400 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
    return fetchGmailWithRetry(url, accessToken, init, attempt + 1);
  }
  return res;
}

async function parseGmailJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      (data?.error?.message as string | undefined) ??
      `Gmail API error (${res.status})`;
    throw new GmailApiError(res.status, message);
  }
  return data as T;
}

export async function getGmailProfile(accessToken: string): Promise<{
  emailAddress: string;
  historyId: string;
}> {
  const res = await fetchGmailWithRetry(
    "https://gmail.googleapis.com/gmail/v1/users/me/profile",
    accessToken
  );
  return parseGmailJson(res);
}

export async function listGmailMessagesPage(
  accessToken: string,
  options?: { pageToken?: string; maxResults?: number; includeSpamTrash?: boolean }
): Promise<{
  messages?: Array<{ id: string; threadId: string }>;
  nextPageToken?: string;
}> {
  const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
  url.searchParams.set("maxResults", String(options?.maxResults ?? 50));
  if (options?.includeSpamTrash ?? true) {
    url.searchParams.set("includeSpamTrash", "true");
  }
  if (options?.pageToken) {
    url.searchParams.set("pageToken", options.pageToken);
  }

  const res = await fetchGmailWithRetry(url.toString(), accessToken);
  return parseGmailJson(res);
}

export async function getGmailMessage(
  accessToken: string,
  messageId: string,
  format: "full" | "metadata" = "full"
): Promise<GmailApiMessage> {
  const url = new URL(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}`
  );
  url.searchParams.set("format", format);
  const res = await fetchGmailWithRetry(url.toString(), accessToken);
  return parseGmailJson(res);
}

export async function listGmailHistoryPage(
  accessToken: string,
  startHistoryId: string,
  pageToken?: string
): Promise<{
  historyId?: string;
  nextPageToken?: string;
  history?: Array<{
    id: string;
    messagesAdded?: Array<{ message: { id: string; threadId: string; labelIds?: string[] } }>;
    messagesDeleted?: Array<{ message: { id: string; threadId: string } }>;
    labelsAdded?: Array<{ message: { id: string; labelIds?: string[] } }>;
    labelsRemoved?: Array<{ message: { id: string; labelIds?: string[] } }>;
  }>;
}> {
  const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/history");
  url.searchParams.set("startHistoryId", startHistoryId);
  url.searchParams.set("maxResults", "100");
  if (pageToken) url.searchParams.set("pageToken", pageToken);

  const res = await fetchGmailWithRetry(url.toString(), accessToken);
  return parseGmailJson(res);
}

export async function modifyGmailMessageLabels(
  accessToken: string,
  messageId: string,
  body: { addLabelIds?: string[]; removeLabelIds?: string[] }
): Promise<GmailApiMessage> {
  const res = await fetchGmailWithRetry(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  return parseGmailJson(res);
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string,
  trash: boolean
): Promise<GmailApiMessage> {
  const action = trash ? "trash" : "untrash";
  const res = await fetchGmailWithRetry(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/${action}`,
    accessToken,
    { method: "POST" }
  );
  return parseGmailJson(res);
}

export async function deleteGmailMessagePermanently(
  accessToken: string,
  messageId: string
): Promise<void> {
  const res = await fetchGmailWithRetry(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}`,
    accessToken,
    { method: "DELETE" }
  );
  if (!res.ok && res.status !== 204 && res.status !== 404) {
    await parseGmailJson(res);
  }
}

export async function sendGmailMessage(
  accessToken: string,
  raw: string,
  threadId?: string
): Promise<{ id: string; threadId: string; labelIds?: string[] }> {
  const res = await fetchGmailWithRetry(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(threadId ? { raw, threadId } : { raw }),
    }
  );
  return parseGmailJson(res);
}

export async function fetchGmailAttachmentBytes(
  accessToken: string,
  messageId: string,
  attachmentId: string
): Promise<Buffer> {
  const res = await fetchGmailWithRetry(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
    accessToken
  );
  const data = await parseGmailJson<{ data?: string }>(res);
  if (!data.data) {
    return Buffer.alloc(0);
  }
  const normalized = data.data.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(`${normalized}${padding}`, "base64");
}
