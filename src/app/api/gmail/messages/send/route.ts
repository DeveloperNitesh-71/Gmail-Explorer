import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { extractRequestIp, recordAuditLog } from "@/lib/security/audit";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import { buildRawMimeEmail, sendGmailMessage } from "@/lib/google/gmail";
import { syncConnectedAccountGmail } from "@/lib/sync/gmail-sync";

const SendEmailSchema = z.object({
  accountId: z.string().uuid(),
  to: z.string().trim().min(3, "Recipient is required."),
  cc: z.string().trim().optional(),
  subject: z.string().trim().min(1, "Subject is required.").max(500),
  bodyText: z.string().min(1, "Message body is required."),
  threadId: z.string().optional(),
  inReplyTo: z.string().optional(),
});

export async function POST(request: Request) {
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

  const body = await request.json().catch(() => null);
  const parsed = SendEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid message payload." },
      { status: 400 }
    );
  }

  const { accessToken, email: fromEmail } = await getValidGoogleAccessToken(
    parsed.data.accountId,
    user.id
  );

  const raw = buildRawMimeEmail({
    from: fromEmail,
    to: parsed.data.to,
    cc: parsed.data.cc,
    subject: parsed.data.subject,
    bodyText: parsed.data.bodyText,
    inReplyTo: parsed.data.inReplyTo,
    references: parsed.data.inReplyTo,
  });

  const sent = await sendGmailMessage(
    accessToken,
    raw,
    parsed.data.threadId
  );

  // Sync incremental Gmail state so the sent email appears immediately in Sent
  try {
    await syncConnectedAccountGmail(user.id, parsed.data.accountId);
  } catch {
    // Non-fatal; email is already sent on Gmail
  }

  await recordAuditLog({
    userId: user.id,
    eventType: "gmail_message.sent",
    resourceType: "connected_account",
    resourceId: parsed.data.accountId,
    ipAddress: extractRequestIp(request),
    metadata: { gmailMessageId: sent.id, to: parsed.data.to },
  });

  return NextResponse.json({ sent: true, id: sent.id, threadId: sent.threadId });
}
