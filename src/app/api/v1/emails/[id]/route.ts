import type { NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { authenticateApiV1Request, jsonApiV1 } from "@/lib/api/v1-auth";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import { getGmailMessage, parseGmailApiMessage } from "@/lib/google/gmail";
import {
  sanitizeEmailHtml,
  wrapEmailInSandboxDocument,
} from "@/lib/security/html-sanitizer";
import type { AttachmentRecord, EmailRecord } from "@/types/database";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateApiV1Request(request, "read:emails");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return jsonApiV1(
      auth.ctx,
      { error: "Invalid email id.", code: "invalid_id" },
      400,
      "invalid_id"
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: email, error } = await admin
    .from("emails")
    .select("*")
    .eq("id", id)
    .eq("user_id", auth.ctx.userId)
    .maybeSingle<EmailRecord>();

  if (error) {
    return jsonApiV1(
      auth.ctx,
      { error: error.message, code: "query_failed" },
      500,
      "query_failed"
    );
  }

  if (!email) {
    return jsonApiV1(
      auth.ctx,
      { error: "Email not found.", code: "not_found" },
      404,
      "not_found"
    );
  }

  const allowRemoteImages =
    request.nextUrl.searchParams.get("loadImages") === "true";

  try {
    const [{ accessToken }, { data: attachments }] = await Promise.all([
      getValidGoogleAccessToken(email.connected_account_id, auth.ctx.userId),
      admin
        .from("attachments")
        .select("*")
        .eq("email_id", email.id)
        .eq("user_id", auth.ctx.userId)
        .order("filename", { ascending: true }),
    ]);

    const rawMsg = await getGmailMessage(
      accessToken,
      email.gmail_message_id,
      "full"
    );
    const parsed = parseGmailApiMessage(rawMsg);
    const sanitizedHtml = parsed.htmlBody
      ? sanitizeEmailHtml(parsed.htmlBody, { allowRemoteImages })
      : null;

    return jsonApiV1(auth.ctx, {
      email,
      sanitizedHtml,
      sanitizedHtmlDocument: sanitizedHtml
        ? wrapEmailInSandboxDocument(sanitizedHtml)
        : null,
      textBody: parsed.textBody,
      attachments: (attachments as AttachmentRecord[] | null) ?? [],
    });
  } catch (err) {
    return jsonApiV1(
      auth.ctx,
      {
        error: err instanceof Error ? err.message : "Failed to load email body.",
        code: "gmail_fetch_failed",
      },
      502,
      "gmail_fetch_failed"
    );
  }
}
