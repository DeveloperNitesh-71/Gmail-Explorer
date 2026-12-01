import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { extractRequestIp, recordAuditLog } from "@/lib/security/audit";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import {
  deleteGmailMessagePermanently,
  getGmailMessage,
  modifyGmailMessageLabels,
  parseGmailApiMessage,
  trashGmailMessage,
} from "@/lib/google/gmail";
import {
  sanitizeEmailHtml,
  wrapEmailInSandboxDocument,
} from "@/lib/security/html-sanitizer";
import type { AttachmentRecord, EmailRecord } from "@/types/database";

const PatchEmailSchema = z.object({
  action: z.enum([
    "markRead",
    "markUnread",
    "star",
    "unstar",
    "archive",
    "trash",
    "untrash",
  ]),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid email id." }, { status: 400 });
  }

  const { data: email } = await supabase
    .from("emails")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle<EmailRecord>();

  if (!email) {
    return NextResponse.json({ error: "Email not found." }, { status: 404 });
  }

  const allowRemoteImages =
    request.nextUrl.searchParams.get("loadImages") === "true";

  const [{ accessToken }, { data: attachments }] = await Promise.all([
    getValidGoogleAccessToken(email.connected_account_id, user.id),
    supabase
      .from("attachments")
      .select("*")
      .eq("email_id", email.id)
      .eq("user_id", user.id)
      .order("filename", { ascending: true }),
  ]);

  const rawMsg = await getGmailMessage(
    accessToken,
    email.gmail_message_id,
    "full"
  );
  const parsed = parseGmailApiMessage(rawMsg);
  const messageIdHeader =
    rawMsg.payload?.headers?.find(
      (h) => h.name.toLowerCase() === "message-id"
    )?.value ?? null;

  const sanitizedDocument = parsed.htmlBody
    ? wrapEmailInSandboxDocument(
        sanitizeEmailHtml(parsed.htmlBody, { allowRemoteImages })
      )
    : null;

  return NextResponse.json({
    email,
    sanitizedHtmlDocument: sanitizedDocument,
    textBody: parsed.textBody,
    messageIdHeader,
    attachments: (attachments as AttachmentRecord[] | null) ?? [],
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid email id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = PatchEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid email action." }, { status: 400 });
  }

  const { data: email } = await supabase
    .from("emails")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle<EmailRecord>();

  if (!email) {
    return NextResponse.json({ error: "Email not found." }, { status: 404 });
  }

  const { accessToken } = await getValidGoogleAccessToken(
    email.connected_account_id,
    user.id
  );

  let updatedMsg;
  const action = parsed.data.action;

  if (action === "trash" || action === "untrash") {
    updatedMsg = await trashGmailMessage(
      accessToken,
      email.gmail_message_id,
      action === "trash"
    );
  } else {
    const labelPatch =
      action === "markRead"
        ? { removeLabelIds: ["UNREAD"] }
        : action === "markUnread"
          ? { addLabelIds: ["UNREAD"] }
          : action === "star"
            ? { addLabelIds: ["STARRED"] }
            : action === "unstar"
              ? { removeLabelIds: ["STARRED"] }
              : { removeLabelIds: ["INBOX"] };

    updatedMsg = await modifyGmailMessageLabels(
      accessToken,
      email.gmail_message_id,
      labelPatch
    );
  }

  const labels = updatedMsg.labelIds ?? email.label_ids;
  const dbPatch = {
    label_ids: labels,
    is_read: !labels.includes("UNREAD"),
    is_starred: labels.includes("STARRED"),
    is_important: labels.includes("IMPORTANT"),
    is_spam: labels.includes("SPAM"),
    is_trash: labels.includes("TRASH"),
  };

  await supabase
    .from("emails")
    .update(dbPatch)
    .eq("id", email.id)
    .eq("user_id", user.id);

  return NextResponse.json({ email: { ...email, ...dbPatch } });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid email id." }, { status: 400 });
  }

  const { data: email } = await supabase
    .from("emails")
    .select("id, connected_account_id, gmail_message_id, subject")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!email) {
    return NextResponse.json({ error: "Email not found." }, { status: 404 });
  }

  const { accessToken } = await getValidGoogleAccessToken(
    email.connected_account_id as string,
    user.id
  );
  await deleteGmailMessagePermanently(
    accessToken,
    email.gmail_message_id as string
  );

  await supabase
    .from("emails")
    .delete()
    .eq("id", email.id)
    .eq("user_id", user.id);

  await recordAuditLog({
    userId: user.id,
    eventType: "gmail_message.deleted_permanently",
    resourceType: "email",
    resourceId: email.id as string,
    ipAddress: extractRequestIp(request),
    metadata: { subject: email.subject },
  });

  return NextResponse.json({ deleted: true });
}
