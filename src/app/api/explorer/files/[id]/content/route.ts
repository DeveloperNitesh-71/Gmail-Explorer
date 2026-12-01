import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import {
  GOOGLE_NATIVE_EXPORTS,
  exportGoogleNativeMedia,
  fetchDriveMediaStream,
  fetchDriveThumbnailResponse,
  getDefaultExportTarget,
} from "@/lib/google/drive";
import { proxyGooglePhotosMediaResponse } from "@/lib/google/photos-proxy";
import type { FileRecord } from "@/types/database";

const SAFE_INLINE_MIME_PREFIXES = ["image/", "video/", "audio/"];
const SAFE_INLINE_EXACT_MIMES = new Set([
  "application/pdf",
  "text/plain",
]);

function isSafeForInlinePreview(mimeType: string): boolean {
  if (mimeType === "image/svg+xml") {
    return false; // Prevent inline script execution inside SVG
  }
  if (SAFE_INLINE_EXACT_MIMES.has(mimeType)) return true;
  return SAFE_INLINE_MIME_PREFIXES.some((prefix) => mimeType.startsWith(prefix));
}

function sanitizeDownloadFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, "_").trim() || "download";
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
    return NextResponse.json({ error: "Invalid file id." }, { status: 400 });
  }

  const { data: file, error } = await supabase
    .from("files")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle<FileRecord>();

  if (error || !file) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const rawMode = request.nextUrl.searchParams.get("mode") ?? "preview";
  const mode =
    rawMode === "thumbnail" || rawMode === "download" ? rawMode : "preview";
  const requestedExportMime = request.nextUrl.searchParams.get("exportMime");

  if (file.source_provider === "google_photos") {
    return proxyGooglePhotosMediaResponse(
      file,
      user.id,
      mode,
      request.headers.get("range")
    );
  }

  try {
    const { accessToken } = await getValidGoogleAccessToken(
      file.connected_account_id,
      user.id
    );

    if (mode === "thumbnail") {
      const thumbRes = await fetchDriveThumbnailResponse(
        accessToken,
        file.external_file_id
      );
      if (!thumbRes || !thumbRes.ok || !thumbRes.body) {
        return new NextResponse(null, { status: 404 });
      }
      return new NextResponse(thumbRes.body, {
        status: 200,
        headers: {
          "Content-Type": thumbRes.headers.get("content-type") ?? "image/png",
          "Cache-Control": "private, max-age=180",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    if (!file.can_download) {
      return NextResponse.json(
        { error: "Download is disabled by Google Drive permissions for this file." },
        { status: 403 }
      );
    }

    let upstreamRes: Response;
    let outputMime = file.mime_type;
    let outputName = sanitizeDownloadFilename(file.name);

    if (file.is_google_native) {
      const allowedTargets = GOOGLE_NATIVE_EXPORTS[file.mime_type] ?? [];
      const chosenTarget =
        allowedTargets.find((t) => t.mimeType === requestedExportMime) ??
        getDefaultExportTarget(file.mime_type);

      if (!chosenTarget) {
        return NextResponse.json(
          { error: "This Google-native file type does not support direct export." },
          { status: 415 }
        );
      }

      upstreamRes = await exportGoogleNativeMedia(
        accessToken,
        file.external_file_id,
        chosenTarget.mimeType
      );
      outputMime = chosenTarget.mimeType;
      if (!outputName.toLowerCase().endsWith(`.${chosenTarget.extension}`)) {
        outputName = `${outputName}.${chosenTarget.extension}`;
      }
    } else {
      const rangeHeader = request.headers.get("range");
      upstreamRes = await fetchDriveMediaStream(
        accessToken,
        file.external_file_id,
        rangeHeader
      );
    }

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return NextResponse.json(
        { error: `Unable to fetch file content (${upstreamRes.status}).` },
        { status: 502 }
      );
    }

    const headers = new Headers();
    headers.set("Content-Type", outputMime || "application/octet-stream");
    headers.set("X-Content-Type-Options", "nosniff");

    const contentLength = upstreamRes.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);

    const contentRange = upstreamRes.headers.get("content-range");
    if (contentRange) headers.set("Content-Range", contentRange);

    const acceptRanges = upstreamRes.headers.get("accept-ranges");
    if (acceptRanges) headers.set("Accept-Ranges", acceptRanges);

    const useInline = mode === "preview" && isSafeForInlinePreview(outputMime);
    headers.set(
      "Content-Disposition",
      `${useInline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(outputName)}`
    );

    return new NextResponse(upstreamRes.body, {
      status: upstreamRes.status,
      headers,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to stream file." },
      { status: 500 }
    );
  }
}
