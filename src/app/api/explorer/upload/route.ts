import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { extractRequestIp, recordAuditLog } from "@/lib/security/audit";
import {
  fetchDriveStorageQuotaSnapshot,
  getValidGoogleAccessToken,
} from "@/lib/google/token-manager";
import {
  classifyDriveFile,
  uploadFileToDriveResumable,
} from "@/lib/google/drive";
import { selectUploadDestinationAccount } from "@/lib/upload/intelligent-router";
import type { ConnectedAccountSafe, StorageStatistics } from "@/types/database";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB server-proxy limit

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

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Invalid multipart upload." }, { status: 400 });
  }

  const file = formData.get("file");
  const mode = formData.get("mode") === "auto" ? "auto" : "manual";
  const requestedAccountId = formData.get("accountId")?.toString() || undefined;
  const requestedFolderId = formData.get("folderId")?.toString() || undefined;

  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json(
      { error: "A non-empty file is required." },
      { status: 400 }
    );
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "File exceeds the 50 MB single-request upload limit." },
      { status: 413 }
    );
  }

  if (requestedAccountId && !z.string().uuid().safeParse(requestedAccountId).success) {
    return NextResponse.json({ error: "Invalid accountId." }, { status: 400 });
  }
  if (requestedFolderId && !z.string().uuid().safeParse(requestedFolderId).success) {
    return NextResponse.json({ error: "Invalid folderId." }, { status: 400 });
  }

  const [{ data: accounts }, { data: stats }] = await Promise.all([
    supabase
      .from("connected_accounts_safe")
      .select("*")
      .eq("user_id", user.id)
      .neq("status", "disconnected"),
    supabase.from("storage_statistics").select("*").eq("user_id", user.id),
  ]);

  const statsMap = new Map(
    ((stats as StorageStatistics[] | null) ?? []).map((s) => [
      s.connected_account_id,
      s,
    ])
  );

  const candidates = ((accounts as ConnectedAccountSafe[] | null) ?? []).map((acc) => {
    const st = statsMap.get(acc.id);
    return {
      accountId: acc.id,
      email: acc.email,
      displayLabel: acc.account_label || acc.display_name || acc.email,
      status: acc.status,
      grantedScopes: acc.granted_scopes,
      isUnlimited: Boolean(st?.is_unlimited),
      availableBytes: st?.available_bytes ?? null,
      totalLimitBytes: st?.total_limit_bytes ?? null,
    };
  });

  let selectedPlan;
  try {
    selectedPlan = selectUploadDestinationAccount({
      candidates,
      fileSizeBytes: file.size,
      mode,
      requestedAccountId,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload validation failed." },
      { status: 422 }
    );
  }

  const targetAccountId = selectedPlan.account.accountId;

  try {
    const { accessToken, email: targetEmail } = await getValidGoogleAccessToken(
      targetAccountId,
      user.id
    );

    // Live Google Drive about.get pre-flight quota verification
    const liveQuota = await fetchDriveStorageQuotaSnapshot(accessToken);
    if (
      liveQuota &&
      !liveQuota.isUnlimited &&
      liveQuota.availableBytes !== null &&
      liveQuota.availableBytes < file.size
    ) {
      return NextResponse.json(
        {
          error: `Live quota check failed: ${targetEmail} does not have enough free space for this file.`,
        },
        { status: 422 }
      );
    }

    // Validate destination folder
    let folderUuid: string | null = null;
    let folderDriveId: string | null = null;

    if (requestedFolderId) {
      const { data: targetFolder } = await supabase
        .from("folders")
        .select("id, drive_folder_id, can_add_children")
        .eq("id", requestedFolderId)
        .eq("connected_account_id", targetAccountId)
        .eq("user_id", user.id)
        .maybeSingle<{
          id: string;
          drive_folder_id: string;
          can_add_children: boolean;
        }>();

      if (!targetFolder) {
        return NextResponse.json(
          { error: "Selected folder does not belong to the destination account." },
          { status: 400 }
        );
      }
      if (!targetFolder.can_add_children) {
        return NextResponse.json(
          { error: "Google Drive permissions forbid uploading into this folder." },
          { status: 403 }
        );
      }
      folderUuid = targetFolder.id;
      folderDriveId = targetFolder.drive_folder_id;
    } else {
      const { data: rootFolder } = await supabase
        .from("folders")
        .select("id, drive_folder_id")
        .eq("connected_account_id", targetAccountId)
        .eq("user_id", user.id)
        .eq("is_root", true)
        .maybeSingle<{ id: string; drive_folder_id: string }>();

      folderUuid = rootFolder?.id ?? null;
      folderDriveId = rootFolder?.drive_folder_id ?? null;
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    const mimeType = file.type || "application/octet-stream";

    const uploaded = await uploadFileToDriveResumable(accessToken, {
      name: file.name,
      mimeType,
      parentDriveId: folderDriveId,
      bytes: buffer,
    });

    const { category, isGoogleNative } = classifyDriveFile(uploaded.mimeType);
    const { data: savedFile, error: insertErr } = await supabase
      .from("files")
      .insert({
        user_id: user.id,
        connected_account_id: targetAccountId,
        source_provider: "google_drive",
        external_file_id: uploaded.id,
        folder_id: folderUuid,
        parent_drive_id: uploaded.parents?.[0] ?? folderDriveId,
        name: uploaded.name || file.name,
        mime_type: uploaded.mimeType || mimeType,
        file_category: category,
        size_bytes: uploaded.size ? Number(uploaded.size) || file.size : file.size,
        is_google_native: isGoogleNative,
        md5_checksum: uploaded.md5Checksum ?? null,
        web_view_link: uploaded.webViewLink ?? null,
        has_thumbnail: Boolean(uploaded.hasThumbnail || uploaded.thumbnailLink),
        owned_by_me: uploaded.ownedByMe ?? true,
        can_edit: uploaded.capabilities?.canEdit ?? true,
        can_rename: uploaded.capabilities?.canRename ?? true,
        can_trash: uploaded.capabilities?.canTrash ?? true,
        can_delete: uploaded.capabilities?.canDelete ?? true,
        can_download: uploaded.capabilities?.canDownload ?? true,
        is_trashed: false,
        uploaded_via_app: true,
        external_created_at: uploaded.createdTime ?? new Date().toISOString(),
        external_modified_at: uploaded.modifiedTime ?? new Date().toISOString(),
        synced_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    const admin = createSupabaseAdminClient();
    const postQuota = await fetchDriveStorageQuotaSnapshot(accessToken);
    if (postQuota) {
      await admin.from("storage_statistics").upsert(
        {
          user_id: user.id,
          connected_account_id: targetAccountId,
          total_limit_bytes: postQuota.totalLimitBytes,
          total_used_bytes: postQuota.totalUsedBytes,
          drive_used_bytes: postQuota.driveUsedBytes,
          drive_trash_bytes: postQuota.driveTrashBytes,
          available_bytes: postQuota.availableBytes,
          is_unlimited: postQuota.isUnlimited,
          captured_at: new Date().toISOString(),
        },
        { onConflict: "connected_account_id" }
      );
    }

    await admin.rpc("refresh_account_item_counts", {
      p_account_id: targetAccountId,
    });

    await recordAuditLog({
      userId: user.id,
      eventType: "drive_file.uploaded",
      resourceType: "file",
      resourceId: savedFile.id as string,
      ipAddress: extractRequestIp(request),
      metadata: {
        name: savedFile.name,
        sizeBytes: file.size,
        accountId: targetAccountId,
        mode,
      },
    });

    return NextResponse.json(
      {
        file: savedFile,
        destinationEmail: targetEmail,
        reason: selectedPlan.reason,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed." },
      { status: 502 }
    );
  }
}
