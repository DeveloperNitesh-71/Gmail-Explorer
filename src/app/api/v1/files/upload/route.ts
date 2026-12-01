import type { NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { authenticateApiV1Request, jsonApiV1 } from "@/lib/api/v1-auth";
import { recordAuditLog } from "@/lib/security/audit";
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

export async function POST(request: NextRequest) {
  const auth = await authenticateApiV1Request(request, "write:files");
  if (!auth.ok) return auth.response;

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return jsonApiV1(
      auth.ctx,
      { error: "Expected multipart/form-data upload.", code: "invalid_multipart" },
      400,
      "invalid_multipart"
    );
  }

  const file = formData.get("file");
  const requestedAccountId = formData.get("accountId")?.toString() || undefined;
  const requestedFolderId = formData.get("folderId")?.toString() || undefined;
  const rawMode = formData.get("mode")?.toString();
  const mode: "manual" | "auto" =
    rawMode === "manual" || (requestedAccountId && rawMode !== "auto")
      ? "manual"
      : "auto";

  if (!(file instanceof File) || file.size <= 0) {
    return jsonApiV1(
      auth.ctx,
      { error: "A non-empty `file` field is required.", code: "missing_file" },
      400,
      "missing_file"
    );
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return jsonApiV1(
      auth.ctx,
      {
        error: "File exceeds the 50 MB single-request upload limit.",
        code: "payload_too_large",
      },
      413,
      "payload_too_large"
    );
  }

  if (requestedAccountId && !z.string().uuid().safeParse(requestedAccountId).success) {
    return jsonApiV1(
      auth.ctx,
      { error: "Invalid accountId UUID.", code: "invalid_account_id" },
      400,
      "invalid_account_id"
    );
  }

  if (requestedFolderId && !z.string().uuid().safeParse(requestedFolderId).success) {
    return jsonApiV1(
      auth.ctx,
      { error: "Invalid folderId UUID.", code: "invalid_folder_id" },
      400,
      "invalid_folder_id"
    );
  }

  const admin = createSupabaseAdminClient();
  const [{ data: accounts }, { data: stats }] = await Promise.all([
    admin
      .from("connected_accounts_safe")
      .select("*")
      .eq("user_id", auth.ctx.userId)
      .neq("status", "disconnected"),
    admin.from("storage_statistics").select("*").eq("user_id", auth.ctx.userId),
  ]);

  const statsMap = new Map(
    ((stats as StorageStatistics[] | null) ?? []).map((s) => [
      s.connected_account_id,
      s,
    ])
  );

  const candidates = ((accounts as ConnectedAccountSafe[] | null) ?? []).map(
    (acc) => {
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
    }
  );

  let selectedPlan;
  try {
    selectedPlan = selectUploadDestinationAccount({
      candidates,
      fileSizeBytes: file.size,
      mode,
      requestedAccountId,
    });
  } catch (err) {
    return jsonApiV1(
      auth.ctx,
      {
        error: err instanceof Error ? err.message : "Upload routing failed.",
        code: "upload_routing_failed",
      },
      422,
      "upload_routing_failed"
    );
  }

  const targetAccountId = selectedPlan.account.accountId;

  try {
    const { accessToken, email: targetEmail } = await getValidGoogleAccessToken(
      targetAccountId,
      auth.ctx.userId
    );

    const liveQuota = await fetchDriveStorageQuotaSnapshot(accessToken);
    if (
      liveQuota &&
      !liveQuota.isUnlimited &&
      liveQuota.availableBytes !== null &&
      liveQuota.availableBytes < file.size
    ) {
      return jsonApiV1(
        auth.ctx,
        {
          error: `Live quota check failed: ${targetEmail} does not have enough free space.`,
          code: "insufficient_storage",
        },
        422,
        "insufficient_storage"
      );
    }

    let folderUuid: string | null = null;
    let folderDriveId: string | null = null;

    if (requestedFolderId) {
      const { data: targetFolder } = await admin
        .from("folders")
        .select("id, drive_folder_id, can_add_children")
        .eq("id", requestedFolderId)
        .eq("connected_account_id", targetAccountId)
        .eq("user_id", auth.ctx.userId)
        .maybeSingle<{
          id: string;
          drive_folder_id: string;
          can_add_children: boolean;
        }>();

      if (!targetFolder) {
        return jsonApiV1(
          auth.ctx,
          {
            error: "Selected folder does not belong to the destination account.",
            code: "invalid_folder",
          },
          400,
          "invalid_folder"
        );
      }

      if (!targetFolder.can_add_children) {
        return jsonApiV1(
          auth.ctx,
          {
            error: "Google Drive permissions forbid uploading into this folder.",
            code: "folder_forbidden",
          },
          403,
          "folder_forbidden"
        );
      }

      folderUuid = targetFolder.id;
      folderDriveId = targetFolder.drive_folder_id;
    } else {
      const { data: rootFolder } = await admin
        .from("folders")
        .select("id, drive_folder_id")
        .eq("connected_account_id", targetAccountId)
        .eq("user_id", auth.ctx.userId)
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
    const { data: savedFile, error: insertErr } = await admin
      .from("files")
      .insert({
        user_id: auth.ctx.userId,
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
      return jsonApiV1(
        auth.ctx,
        { error: insertErr.message, code: "db_insert_failed" },
        500,
        "db_insert_failed"
      );
    }

    const postQuota = await fetchDriveStorageQuotaSnapshot(accessToken);
    if (postQuota) {
      await admin.from("storage_statistics").upsert(
        {
          user_id: auth.ctx.userId,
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
      userId: auth.ctx.userId,
      eventType: "api_v1.file_uploaded",
      resourceType: "file",
      resourceId: savedFile.id as string,
      ipAddress: auth.ctx.ipAddress,
      metadata: {
        name: savedFile.name,
        sizeBytes: file.size,
        accountId: targetAccountId,
        apiKeyId: auth.ctx.apiKeyId,
        mode,
      },
    });

    return jsonApiV1(
      auth.ctx,
      {
        file: savedFile,
        destinationEmail: targetEmail,
        reason: selectedPlan.reason,
      },
      201
    );
  } catch (err) {
    return jsonApiV1(
      auth.ctx,
      {
        error: err instanceof Error ? err.message : "Upload failed.",
        code: "upload_failed",
      },
      502,
      "upload_failed"
    );
  }
}
