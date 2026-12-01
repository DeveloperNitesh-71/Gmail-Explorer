import "server-only";
import { NextResponse } from "next/server";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import { buildPhotosMediaFetchUrl } from "@/lib/google/photos-picker";
import { isSafePreviewMimeType } from "@/lib/explorer/format";
import type { FileRecord } from "@/types/database";

function sanitizeFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, "_").trim() || "photo";
}

/**
 * Streams a Google Photos Picker media item through the backend using the owning
 * account's Bearer token, handling Range requests and expired baseUrl states.
 */
export async function proxyGooglePhotosMediaResponse(
  file: FileRecord,
  userId: string,
  mode: "thumbnail" | "preview" | "download",
  rangeHeader?: string | null
): Promise<NextResponse> {
  if (!file.web_view_link) {
    return NextResponse.json(
      { error: "Media delivery URL is missing. Re-pick from Google Photos." },
      { status: 410 }
    );
  }

  const { accessToken } = await getValidGoogleAccessToken(
    file.connected_account_id,
    userId
  );

  const isVideo = file.file_category === "video" || file.mime_type.startsWith("video/");
  const targetUrl = buildPhotosMediaFetchUrl(file.web_view_link, {
    mode,
    isVideo,
  });

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
  };
  if (rangeHeader && mode !== "thumbnail") {
    headers.Range = rangeHeader;
  }

  const upstream = await fetch(targetUrl, {
    headers,
    cache: "no-store",
  });

  if (upstream.status === 403 || upstream.status === 404 || upstream.status === 410) {
    return NextResponse.json(
      {
        error:
          "Google Photos Picker media link expired (Picker URLs are short-lived). Re-select items in Google Photos Picker to refresh.",
        code: "picker_url_expired",
      },
      { status: 410 }
    );
  }

  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json(
      { error: `Failed to fetch Google Photos media (${upstream.status}).` },
      { status: 502 }
    );
  }

  const outHeaders = new Headers();
  const contentType =
    upstream.headers.get("content-type") ?? file.mime_type ?? "application/octet-stream";
  outHeaders.set("Content-Type", contentType);
  outHeaders.set("X-Content-Type-Options", "nosniff");

  const contentLength = upstream.headers.get("content-length");
  if (contentLength) outHeaders.set("Content-Length", contentLength);

  const contentRange = upstream.headers.get("content-range");
  if (contentRange) outHeaders.set("Content-Range", contentRange);

  const acceptRanges = upstream.headers.get("accept-ranges");
  if (acceptRanges) outHeaders.set("Accept-Ranges", acceptRanges);

  if (mode === "thumbnail") {
    outHeaders.set("Cache-Control", "private, max-age=180");
  } else {
    const safeName = sanitizeFilename(file.name);
    const useInline = mode === "preview" && isSafePreviewMimeType(contentType);
    outHeaders.set(
      "Content-Disposition",
      `${useInline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(safeName)}`
    );
  }

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });
}
