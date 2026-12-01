import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { extractRequestIp, recordAuditLog } from "@/lib/security/audit";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import { createDriveFolder } from "@/lib/google/drive";
import { hasDriveWriteScope } from "@/lib/upload/intelligent-router";

const CreateFolderSchema = z.object({
  accountId: z.string().uuid(),
  parentFolderId: z.string().uuid().optional(),
  name: z
    .string()
    .trim()
    .min(1, "Folder name is required.")
    .max(200, "Folder name must be 200 characters or fewer."),
});

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const accountId = request.nextUrl.searchParams.get("accountId");
  let query = supabase
    .from("folders")
    .select("id, connected_account_id, drive_folder_id, parent_folder_id, name, is_root, can_add_children")
    .eq("user_id", user.id)
    .eq("is_trashed", false)
    .order("is_root", { ascending: false })
    .order("name", { ascending: true })
    .limit(500);

  if (accountId && z.string().uuid().safeParse(accountId).success) {
    query = query.eq("connected_account_id", accountId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ folders: data ?? [] });
}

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
  const parsed = CreateFolderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid folder parameters." },
      { status: 400 }
    );
  }

  const { accountId, parentFolderId, name } = parsed.data;

  const { data: account } = await supabase
    .from("connected_accounts_safe")
    .select("id, granted_scopes, status")
    .eq("id", accountId)
    .eq("user_id", user.id)
    .maybeSingle<{ id: string; granted_scopes: string[]; status: string }>();

  if (!account) {
    return NextResponse.json({ error: "Connected account not found." }, { status: 404 });
  }
  if (account.status !== "active" || !hasDriveWriteScope(account.granted_scopes)) {
    return NextResponse.json(
      { error: "Account is not active or lacks Google Drive write permission." },
      { status: 403 }
    );
  }

  let resolvedParentUuid: string | null = null;
  let resolvedParentDriveId: string | null = null;

  if (parentFolderId) {
    const { data: parentRow } = await supabase
      .from("folders")
      .select("id, drive_folder_id, can_add_children")
      .eq("id", parentFolderId)
      .eq("connected_account_id", accountId)
      .eq("user_id", user.id)
      .maybeSingle<{ id: string; drive_folder_id: string; can_add_children: boolean }>();

    if (!parentRow) {
      return NextResponse.json(
        { error: "Target parent folder not found on this account." },
        { status: 404 }
      );
    }
    if (!parentRow.can_add_children) {
      return NextResponse.json(
        { error: "Google Drive permissions forbid creating folders here." },
        { status: 403 }
      );
    }
    resolvedParentUuid = parentRow.id;
    resolvedParentDriveId = parentRow.drive_folder_id;
  } else {
    const { data: rootRow } = await supabase
      .from("folders")
      .select("id, drive_folder_id")
      .eq("connected_account_id", accountId)
      .eq("user_id", user.id)
      .eq("is_root", true)
      .maybeSingle<{ id: string; drive_folder_id: string }>();

    resolvedParentUuid = rootRow?.id ?? null;
    resolvedParentDriveId = rootRow?.drive_folder_id ?? null;
  }

  try {
    const { accessToken } = await getValidGoogleAccessToken(accountId, user.id);
    const created = await createDriveFolder(accessToken, {
      name,
      parentDriveId: resolvedParentDriveId,
    });

    const { data: savedFolder, error: insertErr } = await supabase
      .from("folders")
      .insert({
        user_id: user.id,
        connected_account_id: accountId,
        drive_folder_id: created.id,
        parent_drive_id: created.parents?.[0] ?? resolvedParentDriveId,
        parent_folder_id: resolvedParentUuid,
        name: created.name || name,
        is_root: false,
        is_trashed: false,
        can_edit: created.capabilities?.canEdit ?? true,
        can_delete: created.capabilities?.canDelete ?? true,
        can_rename: created.capabilities?.canRename ?? true,
        can_add_children: created.capabilities?.canAddChildren ?? true,
        drive_created_at: created.createdTime ?? new Date().toISOString(),
        drive_modified_at: created.modifiedTime ?? new Date().toISOString(),
        synced_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    const admin = createSupabaseAdminClient();
    await admin.rpc("refresh_account_item_counts", { p_account_id: accountId });

    await recordAuditLog({
      userId: user.id,
      eventType: "drive_folder.created",
      resourceType: "folder",
      resourceId: savedFolder.id as string,
      ipAddress: extractRequestIp(request),
      metadata: { name, accountId },
    });

    return NextResponse.json({ folder: savedFolder }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create folder." },
      { status: 502 }
    );
  }
}
