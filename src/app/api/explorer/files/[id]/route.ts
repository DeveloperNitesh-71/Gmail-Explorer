import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { extractRequestIp, recordAuditLog } from "@/lib/security/audit";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import {
  classifyDriveFile,
  copyDriveFile,
  deleteDriveFilePermanently,
  moveDriveFile,
  patchDriveFileMetadata,
} from "@/lib/google/drive";
import type { FileRecord, FolderRecord } from "@/types/database";

const PatchItemSchema = z.object({
  kind: z.enum(["file", "folder"]),
  action: z.enum(["trash", "restore", "rename", "move", "copy"]),
  newName: z.string().trim().min(1).max(200).optional(),
  targetFolderId: z.string().uuid().optional(),
});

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
    return NextResponse.json({ error: "Invalid item id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = PatchItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action payload." }, { status: 400 });
  }

  const { kind, action, newName, targetFolderId } = parsed.data;
  const admin = createSupabaseAdminClient();

  if (kind === "file") {
    const { data: file } = await supabase
      .from("files")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle<FileRecord>();

    if (!file) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    if (file.source_provider !== "google_drive") {
      return NextResponse.json(
        { error: "Google Photos Picker items are read-only." },
        { status: 403 }
      );
    }

    const { accessToken } = await getValidGoogleAccessToken(
      file.connected_account_id,
      user.id
    );

    if (action === "trash" || action === "restore") {
      if (!file.can_trash) {
        return NextResponse.json(
          { error: "Drive permissions forbid trashing or restoring this file." },
          { status: 403 }
        );
      }
      const trashed = action === "trash";
      await patchDriveFileMetadata(accessToken, file.external_file_id, { trashed });
      await supabase
        .from("files")
        .update({ is_trashed: trashed })
        .eq("id", file.id)
        .eq("user_id", user.id);
      await admin.rpc("refresh_account_item_counts", {
        p_account_id: file.connected_account_id,
      });
      return NextResponse.json({ id: file.id, isTrashed: trashed });
    }

    if (action === "rename") {
      if (!file.can_rename) {
        return NextResponse.json(
          { error: "Drive permissions forbid renaming this file." },
          { status: 403 }
        );
      }
      if (!newName) {
        return NextResponse.json({ error: "New name is required." }, { status: 400 });
      }
      const updated = await patchDriveFileMetadata(
        accessToken,
        file.external_file_id,
        { name: newName }
      );
      await supabase
        .from("files")
        .update({
          name: updated.name || newName,
          external_modified_at: updated.modifiedTime ?? new Date().toISOString(),
        })
        .eq("id", file.id)
        .eq("user_id", user.id);

      await recordAuditLog({
        userId: user.id,
        eventType: "drive_file.renamed",
        resourceType: "file",
        resourceId: file.id,
        ipAddress: extractRequestIp(request),
        metadata: { oldName: file.name, newName: updated.name || newName },
      });
      return NextResponse.json({ id: file.id, name: updated.name || newName });
    }

    if (action === "move" || action === "copy") {
      if (!targetFolderId) {
        return NextResponse.json(
          { error: "Target destination folder is required." },
          { status: 400 }
        );
      }
      if (action === "move" && !file.can_edit) {
        return NextResponse.json(
          { error: "Drive permissions forbid moving this file." },
          { status: 403 }
        );
      }

      const { data: targetFolder } = await supabase
        .from("folders")
        .select("*")
        .eq("id", targetFolderId)
        .eq("connected_account_id", file.connected_account_id)
        .eq("user_id", user.id)
        .maybeSingle<FolderRecord>();

      if (!targetFolder) {
        return NextResponse.json(
          { error: "Target folder must belong to the same Google account." },
          { status: 404 }
        );
      }
      if (!targetFolder.can_add_children) {
        return NextResponse.json(
          { error: "Destination folder does not allow adding items." },
          { status: 403 }
        );
      }

      if (action === "move") {
        const moved = await moveDriveFile(accessToken, file.external_file_id, {
          addParentId: targetFolder.drive_folder_id,
          removeParentId: file.parent_drive_id,
        });
        await supabase
          .from("files")
          .update({
            folder_id: targetFolder.id,
            parent_drive_id: moved.parents?.[0] ?? targetFolder.drive_folder_id,
            external_modified_at: moved.modifiedTime ?? new Date().toISOString(),
          })
          .eq("id", file.id)
          .eq("user_id", user.id);

        return NextResponse.json({ id: file.id, folderId: targetFolder.id });
      }

      // Copy
      const copyName = newName || `Copy of ${file.name}`;
      const copied = await copyDriveFile(accessToken, file.external_file_id, {
        name: copyName,
        parentDriveId: targetFolder.drive_folder_id,
      });
      const { category, isGoogleNative } = classifyDriveFile(copied.mimeType);

      const { data: insertedCopy, error: copyErr } = await supabase
        .from("files")
        .insert({
          user_id: user.id,
          connected_account_id: file.connected_account_id,
          source_provider: "google_drive",
          external_file_id: copied.id,
          folder_id: targetFolder.id,
          parent_drive_id: copied.parents?.[0] ?? targetFolder.drive_folder_id,
          name: copied.name || copyName,
          mime_type: copied.mimeType,
          file_category: category,
          size_bytes: copied.size ? Number(copied.size) || 0 : file.size_bytes,
          is_google_native: isGoogleNative,
          md5_checksum: copied.md5Checksum ?? null,
          web_view_link: copied.webViewLink ?? null,
          has_thumbnail: Boolean(copied.hasThumbnail || copied.thumbnailLink),
          owned_by_me: copied.ownedByMe ?? true,
          can_edit: copied.capabilities?.canEdit ?? true,
          can_rename: copied.capabilities?.canRename ?? true,
          can_trash: copied.capabilities?.canTrash ?? true,
          can_delete: copied.capabilities?.canDelete ?? true,
          can_download: copied.capabilities?.canDownload ?? true,
          is_trashed: false,
          external_created_at: copied.createdTime ?? new Date().toISOString(),
          external_modified_at: copied.modifiedTime ?? new Date().toISOString(),
          synced_at: new Date().toISOString(),
        })
        .select("*")
        .single();

      if (copyErr) {
        return NextResponse.json({ error: copyErr.message }, { status: 500 });
      }

      await admin.rpc("refresh_account_item_counts", {
        p_account_id: file.connected_account_id,
      });

      return NextResponse.json({ file: insertedCopy });
    }
  }

  // Folder mutations
  const { data: folder } = await supabase
    .from("folders")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle<FolderRecord>();

  if (!folder || folder.is_root) {
    return NextResponse.json({ error: "Folder not found." }, { status: 404 });
  }

  const { accessToken } = await getValidGoogleAccessToken(
    folder.connected_account_id,
    user.id
  );

  if (action === "trash" || action === "restore") {
    if (!folder.can_edit) {
      return NextResponse.json(
        { error: "Drive permissions forbid modifying this folder." },
        { status: 403 }
      );
    }
    const trashed = action === "trash";
    await patchDriveFileMetadata(accessToken, folder.drive_folder_id, { trashed });
    await supabase
      .from("folders")
      .update({ is_trashed: trashed })
      .eq("id", folder.id)
      .eq("user_id", user.id);
    await admin.rpc("refresh_account_item_counts", {
      p_account_id: folder.connected_account_id,
    });
    return NextResponse.json({ id: folder.id, isTrashed: trashed });
  }

  if (action === "rename") {
    if (!folder.can_rename) {
      return NextResponse.json(
        { error: "Drive permissions forbid renaming this folder." },
        { status: 403 }
      );
    }
    if (!newName) {
      return NextResponse.json({ error: "New folder name is required." }, { status: 400 });
    }
    const updated = await patchDriveFileMetadata(
      accessToken,
      folder.drive_folder_id,
      { name: newName }
    );
    await supabase
      .from("folders")
      .update({
        name: updated.name || newName,
        drive_modified_at: updated.modifiedTime ?? new Date().toISOString(),
      })
      .eq("id", folder.id)
      .eq("user_id", user.id);
    return NextResponse.json({ id: folder.id, name: updated.name || newName });
  }

  if (action === "move") {
    if (!folder.can_edit || !targetFolderId) {
      return NextResponse.json(
        { error: "Target folder is required and must be writable." },
        { status: 400 }
      );
    }
    if (targetFolderId === folder.id) {
      return NextResponse.json(
        { error: "Cannot move a folder into itself." },
        { status: 400 }
      );
    }

    const { data: targetFolder } = await supabase
      .from("folders")
      .select("*")
      .eq("id", targetFolderId)
      .eq("connected_account_id", folder.connected_account_id)
      .eq("user_id", user.id)
      .maybeSingle<FolderRecord>();

    if (!targetFolder || !targetFolder.can_add_children) {
      return NextResponse.json(
        { error: "Destination folder is invalid or read-only." },
        { status: 403 }
      );
    }

    const moved = await moveDriveFile(accessToken, folder.drive_folder_id, {
      addParentId: targetFolder.drive_folder_id,
      removeParentId: folder.parent_drive_id,
    });
    await supabase
      .from("folders")
      .update({
        parent_folder_id: targetFolder.id,
        parent_drive_id: moved.parents?.[0] ?? targetFolder.drive_folder_id,
        drive_modified_at: moved.modifiedTime ?? new Date().toISOString(),
      })
      .eq("id", folder.id)
      .eq("user_id", user.id);

    return NextResponse.json({ id: folder.id, parentFolderId: targetFolder.id });
  }

  return NextResponse.json(
    { error: "Copying entire folders is not supported." },
    { status: 400 }
  );
}

export async function DELETE(
  request: NextRequest,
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
  const kind = request.nextUrl.searchParams.get("kind") === "folder" ? "folder" : "file";
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid item id." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();

  if (kind === "file") {
    const { data: file } = await supabase
      .from("files")
      .select("id, name, connected_account_id, source_provider, external_file_id, can_delete")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!file) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    if (!file.can_delete) {
      return NextResponse.json(
        { error: "Google Drive permissions do not allow permanent deletion of this file." },
        { status: 403 }
      );
    }

    if (file.source_provider === "google_drive") {
      const { accessToken } = await getValidGoogleAccessToken(
        file.connected_account_id as string,
        user.id
      );
      await deleteDriveFilePermanently(accessToken, file.external_file_id as string);
    }

    await supabase.from("files").delete().eq("id", file.id).eq("user_id", user.id);
    await admin.rpc("refresh_account_item_counts", {
      p_account_id: file.connected_account_id,
    });

    await recordAuditLog({
      userId: user.id,
      eventType: "drive_file.deleted_permanently",
      resourceType: "file",
      resourceId: file.id,
      ipAddress: extractRequestIp(request),
      metadata: { name: file.name, accountId: file.connected_account_id },
    });

    return NextResponse.json({ deleted: true });
  }

  const { data: folder } = await supabase
    .from("folders")
    .select("id, name, connected_account_id, drive_folder_id, is_root, can_delete")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!folder || folder.is_root) {
    return NextResponse.json({ error: "Folder not found." }, { status: 404 });
  }
  if (!folder.can_delete) {
    return NextResponse.json(
      { error: "Google Drive permissions do not allow permanent deletion of this folder." },
      { status: 403 }
    );
  }

  const { accessToken } = await getValidGoogleAccessToken(
    folder.connected_account_id as string,
    user.id
  );
  await deleteDriveFilePermanently(accessToken, folder.drive_folder_id as string);

  await supabase.from("folders").delete().eq("id", folder.id).eq("user_id", user.id);
  await admin.rpc("refresh_account_item_counts", {
    p_account_id: folder.connected_account_id,
  });

  await recordAuditLog({
    userId: user.id,
    eventType: "drive_folder.deleted_permanently",
    resourceType: "folder",
    resourceId: folder.id,
    ipAddress: extractRequestIp(request),
    metadata: { name: folder.name, accountId: folder.connected_account_id },
  });

  return NextResponse.json({ deleted: true });
}
