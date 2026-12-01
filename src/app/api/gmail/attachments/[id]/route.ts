import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import { fetchGmailAttachmentBytes } from "@/lib/google/gmail";
import { isSafePreviewMimeType } from "@/lib/explorer/format";
import type { AttachmentRecord } from "@/types/database";

function sanitizeAttachmentFilename(filename: string): string {
  return filename.replace(/["\\\r\n]/g, "_").trim() || "attachment";
}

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
    return NextResponse.json(
      { error: "Invalid attachment id." },
      { status: 400 }
    );
  }

  const { data: attachment, error } = await supabase
    .from("attachments")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle<AttachmentRecord>();

  if (error || !attachment) {
    return NextResponse.json(
      { error: "Attachment not found." },
      { status: 404 }
    );
  }

  const mode = request.nextUrl.searchParams.get("mode") ?? "download";

  try {
    const { accessToken } = await getValidGoogleAccessToken(
      attachment.connected_account_id,
      user.id
    );

    const bytes = await fetchGmailAttachmentBytes(
      accessToken,
      attachment.gmail_message_id,
      attachment.gmail_attachment_id
    );

    const mimeType = attachment.mime_type || "application/octet-stream";
    const safeName = sanitizeAttachmentFilename(attachment.filename);
    const useInline = mode === "preview" && isSafePreviewMimeType(mimeType);

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(bytes.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=120",
        "Content-Disposition": `${useInline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(safeName)}`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to fetch attachment.",
      },
      { status: 500 }
    );
  }
}
