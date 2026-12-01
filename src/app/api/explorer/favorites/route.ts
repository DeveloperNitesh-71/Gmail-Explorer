import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifySameOrigin } from "@/lib/security/csrf";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import { patchDriveFileMetadata } from "@/lib/google/drive";

const FavoriteToggleSchema = z.object({
  itemId: z.string().uuid(),
  itemType: z.enum(["file", "folder"]),
  favorite: z.boolean(),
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
  const parsed = FavoriteToggleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid favorite payload." }, { status: 400 });
  }

  const { itemId, itemType, favorite } = parsed.data;

  if (itemType === "file") {
    const { data: file } = await supabase
      .from("files")
      .select("id, connected_account_id, source_provider, external_file_id")
      .eq("id", itemId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!file) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    if (favorite) {
      await supabase.from("favorites").upsert(
        {
          user_id: user.id,
          connected_account_id: file.connected_account_id,
          item_type: "file",
          file_id: file.id,
        },
        { onConflict: "user_id,file_id", ignoreDuplicates: true }
      );
    } else {
      await supabase
        .from("favorites")
        .delete()
        .eq("user_id", user.id)
        .eq("file_id", file.id);
    }

    if (file.source_provider === "google_drive") {
      try {
        const { accessToken } = await getValidGoogleAccessToken(
          file.connected_account_id as string,
          user.id
        );
        await patchDriveFileMetadata(
          accessToken,
          file.external_file_id as string,
          { starred: favorite }
        );
      } catch {
        // Keep local favorite even if Drive star sync fails transiently
      }
    }

    return NextResponse.json({ favorite });
  }

  const { data: folder } = await supabase
    .from("folders")
    .select("id, connected_account_id, drive_folder_id")
    .eq("id", itemId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!folder) {
    return NextResponse.json({ error: "Folder not found." }, { status: 404 });
  }

  if (favorite) {
    await supabase.from("favorites").upsert(
      {
        user_id: user.id,
        connected_account_id: folder.connected_account_id,
        item_type: "folder",
        folder_id: folder.id,
      },
      { onConflict: "user_id,folder_id", ignoreDuplicates: true }
    );
  } else {
    await supabase
      .from("favorites")
      .delete()
      .eq("user_id", user.id)
      .eq("folder_id", folder.id);
  }

  try {
    const { accessToken } = await getValidGoogleAccessToken(
      folder.connected_account_id as string,
      user.id
    );
    await patchDriveFileMetadata(accessToken, folder.drive_folder_id as string, {
      starred: favorite,
    });
  } catch {
    // Non-fatal
  }

  return NextResponse.json({ favorite });
}
