import type { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  authenticateApiV1Request,
  hasRequiredApiScope,
  jsonApiV1,
} from "@/lib/api/v1-auth";
import { parsePaginationParams } from "@/lib/api/v1-queries";
import type { EmailRecord, FileRecord } from "@/types/database";

export async function GET(request: NextRequest) {
  const auth = await authenticateApiV1Request(request, "read:files");
  if (!auth.ok) return auth.response;

  const { limit } = parsePaginationParams(request);
  const cappedLimit = Math.min(limit, 50);
  const accountId = request.nextUrl.searchParams.get("accountId");
  const includeEmails = hasRequiredApiScope(auth.ctx.scopes, "read:emails");

  const admin = createSupabaseAdminClient();

  let recentFilesQuery = admin
    .from("files")
    .select("*")
    .eq("user_id", auth.ctx.userId)
    .eq("is_trashed", false)
    .order("external_modified_at", { ascending: false, nullsFirst: false })
    .limit(cappedLimit);

  let uploadedFilesQuery = admin
    .from("files")
    .select("*")
    .eq("user_id", auth.ctx.userId)
    .eq("is_trashed", false)
    .eq("uploaded_via_app", true)
    .order("created_at", { ascending: false })
    .limit(cappedLimit);

  if (accountId && accountId !== "all") {
    recentFilesQuery = recentFilesQuery.eq("connected_account_id", accountId);
    uploadedFilesQuery = uploadedFilesQuery.eq("connected_account_id", accountId);
  }

  let recentEmails: EmailRecord[] = [];
  if (includeEmails) {
    let emailQuery = admin
      .from("emails")
      .select("*")
      .eq("user_id", auth.ctx.userId)
      .eq("is_trash", false)
      .eq("is_spam", false)
      .order("internal_date", { ascending: false })
      .limit(cappedLimit);

    if (accountId && accountId !== "all") {
      emailQuery = emailQuery.eq("connected_account_id", accountId);
    }

    const [{ data: files }, { data: uploaded }, { data: emails }] =
      await Promise.all([recentFilesQuery, uploadedFilesQuery, emailQuery]);

    recentEmails = (emails as EmailRecord[] | null) ?? [];
    return jsonApiV1(auth.ctx, {
      recentFiles: (files as FileRecord[] | null) ?? [],
      recentlyUploadedFiles: (uploaded as FileRecord[] | null) ?? [],
      recentEmails,
    });
  }

  const [{ data: files }, { data: uploaded }] = await Promise.all([
    recentFilesQuery,
    uploadedFilesQuery,
  ]);

  return jsonApiV1(auth.ctx, {
    recentFiles: (files as FileRecord[] | null) ?? [],
    recentlyUploadedFiles: (uploaded as FileRecord[] | null) ?? [],
    recentEmails,
  });
}
