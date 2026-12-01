import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  DRIVE_FOLDER_MIME,
  DRIVE_SHORTCUT_MIME,
  DriveApiError,
  classifyDriveFile,
  getDriveChangesStartPageToken,
  getDriveRootFolder,
  listDriveChangesPage,
  listDriveFilesPage,
  type DriveApiFile,
} from "@/lib/google/drive";
import {
  GoogleReauthRequiredError,
  fetchDriveStorageQuotaSnapshot,
  getValidGoogleAccessToken,
} from "@/lib/google/token-manager";

export interface DriveSyncResult {
  accountId: string;
  mode: "initial" | "incremental";
  itemsProcessed: number;
  foldersSynced: number;
  filesSynced: number;
  itemsRemoved: number;
  durationMs: number;
}

function toFolderUpsertRow(
  userId: string,
  accountId: string,
  item: DriveApiFile
) {
  return {
    user_id: userId,
    connected_account_id: accountId,
    drive_folder_id: item.id,
    parent_drive_id: item.parents?.[0] ?? null,
    name: item.name || "Untitled folder",
    is_root: false,
    is_trashed: Boolean(item.trashed),
    is_starred_in_drive: Boolean(item.starred),
    can_edit: item.capabilities?.canEdit ?? true,
    can_delete: item.capabilities?.canDelete ?? false,
    can_rename: item.capabilities?.canRename ?? true,
    can_add_children: item.capabilities?.canAddChildren ?? true,
    drive_created_at: item.createdTime ?? null,
    drive_modified_at: item.modifiedTime ?? null,
    synced_at: new Date().toISOString(),
  };
}

function toFileUpsertRow(
  userId: string,
  accountId: string,
  item: DriveApiFile,
  folderIdByDriveId: Map<string, string>
) {
  const { category, isGoogleNative } = classifyDriveFile(item.mimeType);
  const parentDriveId = item.parents?.[0] ?? null;
  const folderId = parentDriveId ? (folderIdByDriveId.get(parentDriveId) ?? null) : null;
  const isShortcut = item.mimeType === DRIVE_SHORTCUT_MIME;

  const width =
    item.imageMediaMetadata?.width ?? item.videoMediaMetadata?.width ?? null;
  const height =
    item.imageMediaMetadata?.height ?? item.videoMediaMetadata?.height ?? null;
  const durationMs = item.videoMediaMetadata?.durationMillis
    ? Number(item.videoMediaMetadata.durationMillis)
    : null;

  let mediaTakenAt: string | null = null;
  if (item.imageMediaMetadata?.time) {
    // EXIF format "YYYY:MM:DD HH:MM:SS" -> ISO when parsable
    const normalized = item.imageMediaMetadata.time.replace(
      /^(\d{4}):(\d{2}):(\d{2})/,
      "$1-$2-$3"
    );
    const parsed = new Date(normalized);
    if (!Number.isNaN(parsed.getTime())) {
      mediaTakenAt = parsed.toISOString();
    }
  }

  return {
    user_id: userId,
    connected_account_id: accountId,
    source_provider: "google_drive" as const,
    external_file_id: item.id,
    folder_id: folderId,
    parent_drive_id: parentDriveId,
    name: item.name || "Untitled file",
    mime_type: item.mimeType,
    file_category: category,
    size_bytes: item.size ? Number(item.size) || 0 : 0,
    is_google_native: isGoogleNative,
    md5_checksum: item.md5Checksum ?? null,
    web_view_link: item.webViewLink ?? null,
    has_thumbnail: Boolean(item.hasThumbnail || item.thumbnailLink),
    width,
    height,
    duration_ms: Number.isFinite(durationMs) ? durationMs : null,
    camera_make: item.imageMediaMetadata?.cameraMake ?? null,
    camera_model: item.imageMediaMetadata?.cameraModel ?? null,
    media_taken_at: mediaTakenAt,
    owned_by_me: item.ownedByMe ?? true,
    can_edit: item.capabilities?.canEdit ?? true,
    can_rename: item.capabilities?.canRename ?? true,
    can_trash: item.capabilities?.canTrash ?? true,
    can_delete: item.capabilities?.canDelete ?? false,
    can_download: isShortcut ? false : (item.capabilities?.canDownload ?? true),
    is_trashed: Boolean(item.trashed),
    external_created_at: item.createdTime ?? null,
    external_modified_at: item.modifiedTime ?? null,
    synced_at: new Date().toISOString(),
  };
}

async function loadFolderIdMap(
  accountId: string
): Promise<Map<string, string>> {
  const admin = createSupabaseAdminClient();
  const map = new Map<string, string>();
  let from = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await admin
      .from("folders")
      .select("id, drive_folder_id")
      .eq("connected_account_id", accountId)
      .range(from, from + pageSize - 1);

    if (error || !data || data.length === 0) break;
    for (const row of data) {
      map.set(row.drive_folder_id as string, row.id as string);
    }
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return map;
}

async function resolveMissingParentLinks(accountId: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const folderMap = await loadFolderIdMap(accountId);

  const { data: unlinkedFolders } = await admin
    .from("folders")
    .select("id, parent_drive_id, parent_folder_id")
    .eq("connected_account_id", accountId)
    .not("parent_drive_id", "is", null)
    .is("parent_folder_id", null);

  if (unlinkedFolders?.length) {
    for (const folder of unlinkedFolders) {
      const parentUuid = folderMap.get(folder.parent_drive_id as string);
      if (parentUuid) {
        await admin
          .from("folders")
          .update({ parent_folder_id: parentUuid })
          .eq("id", folder.id);
      }
    }
  }

  const { data: unlinkedFiles } = await admin
    .from("files")
    .select("id, parent_drive_id")
    .eq("connected_account_id", accountId)
    .eq("source_provider", "google_drive")
    .not("parent_drive_id", "is", null)
    .is("folder_id", null);

  if (unlinkedFiles?.length) {
    for (const file of unlinkedFiles) {
      const folderUuid = folderMap.get(file.parent_drive_id as string);
      if (folderUuid) {
        await admin
          .from("files")
          .update({ folder_id: folderUuid })
          .eq("id", file.id);
      }
    }
  }
}

async function syncQuotaAndCounts(
  userId: string,
  accountId: string,
  accessToken: string
): Promise<void> {
  const admin = createSupabaseAdminClient();
  const quota = await fetchDriveStorageQuotaSnapshot(accessToken);

  if (quota) {
    await admin.from("storage_statistics").upsert(
      {
        user_id: userId,
        connected_account_id: accountId,
        total_limit_bytes: quota.totalLimitBytes,
        total_used_bytes: quota.totalUsedBytes,
        drive_used_bytes: quota.driveUsedBytes,
        drive_trash_bytes: quota.driveTrashBytes,
        available_bytes: quota.availableBytes,
        is_unlimited: quota.isUnlimited,
        captured_at: new Date().toISOString(),
      },
      { onConflict: "connected_account_id" }
    );
  }

  await admin.rpc("refresh_account_item_counts", { p_account_id: accountId });
}

async function persistDriveBatch(
  userId: string,
  accountId: string,
  items: DriveApiFile[]
): Promise<{ foldersSynced: number; filesSynced: number }> {
  const admin = createSupabaseAdminClient();
  const folderItems = items.filter((i) => i.mimeType === DRIVE_FOLDER_MIME);
  const fileItems = items.filter((i) => i.mimeType !== DRIVE_FOLDER_MIME);

  if (folderItems.length > 0) {
    const folderRows = folderItems.map((item) =>
      toFolderUpsertRow(userId, accountId, item)
    );
    const { error } = await admin
      .from("folders")
      .upsert(folderRows, { onConflict: "connected_account_id,drive_folder_id" });
    if (error) {
      throw new Error(`Failed to upsert Drive folders: ${error.message}`);
    }
  }

  const folderMap = await loadFolderIdMap(accountId);

  if (fileItems.length > 0) {
    const fileRows = fileItems.map((item) =>
      toFileUpsertRow(userId, accountId, item, folderMap)
    );
    const { error } = await admin.from("files").upsert(fileRows, {
      onConflict: "connected_account_id,source_provider,external_file_id",
    });
    if (error) {
      throw new Error(`Failed to upsert Drive files: ${error.message}`);
    }
  }

  return {
    foldersSynced: folderItems.length,
    filesSynced: fileItems.length,
  };
}

/**
 * Runs an initial or incremental Google Drive synchronization for a connected account.
 * Metadata-first: never downloads file binaries during sync.
 */
export async function syncConnectedAccountDrive(
  userId: string,
  accountId: string,
  options?: { forceFull?: boolean }
): Promise<DriveSyncResult> {
  const startedAtMs = Date.now();
  const startedAtIso = new Date(startedAtMs).toISOString();
  const admin = createSupabaseAdminClient();

  const { data: account, error: accErr } = await admin
    .from("connected_accounts")
    .select("id, user_id, drive_start_page_token, status")
    .eq("id", accountId)
    .eq("user_id", userId)
    .maybeSingle<{
      id: string;
      user_id: string;
      drive_start_page_token: string | null;
      status: string;
    }>();

  if (accErr || !account) {
    throw new Error("Connected Google account not found.");
  }

  const useInitial = options?.forceFull || !account.drive_start_page_token;
  const jobType = useInitial ? "initial_drive" : "incremental_drive";

  const { data: jobRow } = await admin
    .from("sync_jobs")
    .insert({
      user_id: userId,
      connected_account_id: accountId,
      job_type: jobType,
      status: "running",
      locked_at: startedAtIso,
      locked_by: "drive-sync-runner",
    })
    .select("id")
    .single<{ id: string }>();

  await admin
    .from("connected_accounts")
    .update({ status: "syncing" })
    .eq("id", accountId)
    .eq("user_id", userId);

  let foldersSynced = 0;
  let filesSynced = 0;
  let itemsRemoved = 0;

  try {
    const { accessToken } = await getValidGoogleAccessToken(accountId, userId);

    // Ensure root folder exists for This PC drive hierarchy
    const rootFolder = await getDriveRootFolder(accessToken);
    await admin.from("folders").upsert(
      {
        user_id: userId,
        connected_account_id: accountId,
        drive_folder_id: rootFolder.id,
        parent_drive_id: null,
        parent_folder_id: null,
        name: rootFolder.name || "My Drive",
        is_root: true,
        is_trashed: false,
        can_edit: true,
        can_delete: false,
        can_rename: false,
        can_add_children: true,
        synced_at: new Date().toISOString(),
      },
      { onConflict: "connected_account_id,drive_folder_id" }
    );

    let nextStartPageToken = account.drive_start_page_token;

    if (useInitial) {
      nextStartPageToken = await getDriveChangesStartPageToken(accessToken);
      let pageToken: string | undefined;
      let pages = 0;

      do {
        const page = await listDriveFilesPage(accessToken, pageToken);
        const batch = page.files ?? [];
        if (batch.length > 0) {
          const counts = await persistDriveBatch(userId, accountId, batch);
          foldersSynced += counts.foldersSynced;
          filesSynced += counts.filesSynced;
        }
        pageToken = page.nextPageToken;
        pages += 1;
      } while (pageToken && pages < 30);
    } else {
      let pageToken: string | undefined = account.drive_start_page_token!;
      let pages = 0;

      try {
        while (pageToken && pages < 30) {
          const res = await listDriveChangesPage(accessToken, pageToken);
          const changes = res.changes ?? [];

          const removedDriveIds: string[] = [];
          const updatedFiles: DriveApiFile[] = [];

          for (const change of changes) {
            if (change.removed || !change.file) {
              removedDriveIds.push(change.fileId);
            } else {
              updatedFiles.push(change.file);
            }
          }

          if (removedDriveIds.length > 0) {
            await admin
              .from("files")
              .delete()
              .eq("connected_account_id", accountId)
              .eq("source_provider", "google_drive")
              .in("external_file_id", removedDriveIds);

            await admin
              .from("folders")
              .delete()
              .eq("connected_account_id", accountId)
              .eq("is_root", false)
              .in("drive_folder_id", removedDriveIds);

            itemsRemoved += removedDriveIds.length;
          }

          if (updatedFiles.length > 0) {
            const counts = await persistDriveBatch(
              userId,
              accountId,
              updatedFiles
            );
            foldersSynced += counts.foldersSynced;
            filesSynced += counts.filesSynced;
          }

          if (res.newStartPageToken) {
            nextStartPageToken = res.newStartPageToken;
            pageToken = undefined;
          } else {
            pageToken = res.nextPageToken;
          }
          pages += 1;
        }
      } catch (err) {
        if (
          err instanceof DriveApiError &&
          (err.status === 410 || err.status === 404)
        ) {
          // Expired startPageToken: clear cursor and run clean initial reconciliation
          await admin
            .from("connected_accounts")
            .update({ drive_start_page_token: null })
            .eq("id", accountId);
          return syncConnectedAccountDrive(userId, accountId, {
            forceFull: true,
          });
        }
        throw err;
      }
    }

    await resolveMissingParentLinks(accountId);
    await syncQuotaAndCounts(userId, accountId, accessToken);

    const finishedIso = new Date().toISOString();
    const durationMs = Date.now() - startedAtMs;
    const itemsProcessed = foldersSynced + filesSynced + itemsRemoved;

    await admin
      .from("connected_accounts")
      .update({
        drive_start_page_token: nextStartPageToken,
        last_drive_sync_at: finishedIso,
        last_quota_sync_at: finishedIso,
        status: "active",
        last_error_code: null,
        last_error_message: null,
      })
      .eq("id", accountId)
      .eq("user_id", userId);

    if (jobRow?.id) {
      await admin
        .from("sync_jobs")
        .update({ status: "completed", locked_at: null })
        .eq("id", jobRow.id);
    }

    await admin.from("sync_history").insert({
      user_id: userId,
      connected_account_id: accountId,
      sync_job_id: jobRow?.id ?? null,
      job_type: jobType,
      status: "completed",
      items_processed: itemsProcessed,
      items_added: foldersSynced + filesSynced,
      items_deleted: itemsRemoved,
      duration_ms: durationMs,
      started_at: startedAtIso,
      finished_at: finishedIso,
    });

    return {
      accountId,
      mode: useInitial ? "initial" : "incremental",
      itemsProcessed,
      foldersSynced,
      filesSynced,
      itemsRemoved,
      durationMs,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Google Drive synchronization failed.";
    const isReauth = err instanceof GoogleReauthRequiredError;

    await admin
      .from("connected_accounts")
      .update({
        status: isReauth ? "needs_reauth" : "error",
        last_error_code: isReauth ? "invalid_grant" : "drive_sync_failed",
        last_error_message: message,
      })
      .eq("id", accountId)
      .eq("user_id", userId);

    if (jobRow?.id) {
      await admin
        .from("sync_jobs")
        .update({
          status: "failed",
          error_message: message,
          locked_at: null,
        })
        .eq("id", jobRow.id);
    }

    await admin.from("sync_history").insert({
      user_id: userId,
      connected_account_id: accountId,
      sync_job_id: jobRow?.id ?? null,
      job_type: jobType,
      status: "failed",
      items_processed: foldersSynced + filesSynced + itemsRemoved,
      duration_ms: Date.now() - startedAtMs,
      error_code: isReauth ? "invalid_grant" : "drive_sync_failed",
      error_message: message,
      started_at: startedAtIso,
      finished_at: new Date().toISOString(),
    });

    throw err;
  }
}
