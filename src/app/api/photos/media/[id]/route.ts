import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { proxyGooglePhotosMediaResponse } from "@/lib/google/photos-proxy";
import type { FileRecord } from "@/types/database";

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
    return NextResponse.json({ error: "Invalid media id." }, { status: 400 });
  }

  const { data: file } = await supabase
    .from("files")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("source_provider", "google_photos")
    .maybeSingle<FileRecord>();

  if (!file) {
    return NextResponse.json({ error: "Photo item not found." }, { status: 404 });
  }

  const rawMode = request.nextUrl.searchParams.get("mode") ?? "preview";
  const mode =
    rawMode === "thumbnail" || rawMode === "download" ? rawMode : "preview";

  return proxyGooglePhotosMediaResponse(
    file,
    user.id,
    mode,
    request.headers.get("range")
  );
}
