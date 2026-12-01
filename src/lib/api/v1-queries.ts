import "server-only";
import type { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { FileCategory, FileRecord } from "@/types/database";

export function parsePaginationParams(request: NextRequest): {
  limit: number;
  offset: number;
} {
  const sp = request.nextUrl.searchParams;
  const rawLimit = Number(sp.get("limit") ?? 50);
  const rawOffset = Number(sp.get("offset") ?? 0);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(200, Math.max(1, Math.trunc(rawLimit)))
    : 50;
  const offset = Number.isFinite(rawOffset)
    ? Math.max(0, Math.trunc(rawOffset))
    : 0;
  return { limit, offset };
}

export async function queryV1Files(
  userId: string,
  request: NextRequest,
  forcedCategories?: FileCategory[]
): Promise<{ files: FileRecord[]; total: number; limit: number; offset: number }> {
  const sp = request.nextUrl.searchParams;
  const { limit, offset } = parsePaginationParams(request);
  const accountId = sp.get("accountId");
  const folderId = sp.get("folderId");
  const source = sp.get("source");
  const categoryParam = sp.get("category") as FileCategory | null;
  const q = sp.get("q")?.trim();

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("files")
    .select(
      "id, user_id, connected_account_id, source_provider, external_file_id, folder_id, parent_drive_id, name, mime_type, file_category, size_bytes, is_google_native, md5_checksum, has_thumbnail, width, height, duration_ms, camera_make, camera_model, media_taken_at, owned_by_me, can_edit, can_rename, can_trash, can_delete, can_download, is_trashed, uploaded_via_app, external_created_at, external_modified_at, synced_at",
      { count: "exact" }
    )
    .eq("user_id", userId)
    .eq("is_trashed", false)
    .order("external_modified_at", { ascending: false, nullsFirst: false })
    .range(offset, offset + limit - 1);

  if (accountId) query = query.eq("connected_account_id", accountId);
  if (folderId) query = query.eq("folder_id", folderId);
  if (source === "google_drive" || source === "google_photos") {
    query = query.eq("source_provider", source);
  }
  if (forcedCategories?.length) {
    query = query.in("file_category", forcedCategories);
  } else if (categoryParam) {
    query = query.eq("file_category", categoryParam);
  }
  if (q) {
    query = query.ilike("name", `%${q.replace(/[%_]/g, "")}%`);
  }

  const { data, count } = await query;
  return {
    files: (data as FileRecord[] | null) ?? [],
    total: count ?? 0,
    limit,
    offset,
  };
}
