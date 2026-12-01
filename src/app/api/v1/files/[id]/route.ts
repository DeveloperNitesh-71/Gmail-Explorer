import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  authenticateApiV1Request,
  jsonApiV1,
  recordApiV1Log,
} from "@/lib/api/v1-auth";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import {
  GOOGLE_NATIVE_EXPORTS,
  exportGoogleNativeMedia,
  fetchDriveMediaStream,
  getDefaultExportTarget,
} from "@/lib/google/drive";
import { proxyGooglePhotosMediaResponse } from "@/lib/google/photos-proxy";
import type { FileRecord } from "@/types/database";

function sanitizeDownloadFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, "_").trim() || "download";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateApiV1Request(request, "read:files");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return jsonApiV1(
      auth.ctx,
      { error: "Invalid file id.", code: "invalid_id" },
      400,
      "invalid_id"
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: file, error } = await admin
    .from("files")
    .select("*")
    .eq("id", id)
    .eq("user_id", auth.ctx.userId)
    .maybeSingle<FileRecord>();

  if (error) {
    return jsonApiV1(
      auth.ctx,
      { error: error.message, code: "query_failed" },
      500,
      "query_failed"
    );
  }

  if (!file) {
    return jsonApiV1(
      auth.ctx,
      { error: "File not found.", code: "not_found" },
      404,
      "not_found"
    );
  }

  const shouldDownload = request.nextUrl.searchParams.get("download") === "true";
  if (!shouldDownload) {
    return jsonApiV1(auth.ctx, { file });
  }

  if (file.source_provider === "google_photos") {
    const res = await proxyGooglePhotosMediaResponse(
      file,
      auth.ctx.userId,
      "download",
      request.headers.get("range")
    );
    await recordApiV1Log({
      userId: auth.ctx.userId,
      apiKeyId: auth.ctx.apiKeyId,
      method: auth.ctx.method,
      endpoint: auth.ctx.endpoint,
      statusCode: res.status,
      latencyMs: Date.now() - auth.ctx.startedAtMs,
      ipAddress: auth.ctx.ipAddress,
      userAgent: auth.ctx.userAgent,
      errorCode: res.ok ? null : "upstream_download_failed",
    });
    return res;
  }

  if (!file.can_download) {
    return jsonApiV1(
      auth.ctx,
      { error: "Download is disabled for this file.", code: "forbidden_download" },
      403,
      "forbidden_download"
    );
  }

  const requestedExportMime = request.nextUrl.searchParams.get("exportMime");

  try {
    const { accessToken } = await getValidGoogleAccessToken(
      file.connected_account_id,
      auth.ctx.userId
    );

    let upstreamRes: Response;
    let outputMime = file.mime_type;
    let outputName = sanitizeDownloadFilename(file.name);

    if (file.is_google_native) {
      const allowedTargets = GOOGLE_NATIVE_EXPORTS[file.mime_type] ?? [];
      const chosenTarget =
        allowedTargets.find((t) => t.mimeType === requestedExportMime) ??
        getDefaultExportTarget(file.mime_type);

      if (!chosenTarget) {
        return jsonApiV1(
          auth.ctx,
          {
            error: "Google-native file type does not support direct export.",
            code: "unsupported_export",
          },
          415,
          "unsupported_export"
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
      upstreamRes = await fetchDriveMediaStream(
        accessToken,
        file.external_file_id,
        request.headers.get("range")
      );
    }

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return jsonApiV1(
        auth.ctx,
        {
          error: `Upstream file download failed (${upstreamRes.status}).`,
          code: "upstream_download_failed",
        },
        502,
        "upstream_download_failed"
      );
    }

    const headers = new Headers();
    headers.set("Content-Type", outputMime || "application/octet-stream");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(outputName)}`
    );

    const contentLength = upstreamRes.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);
    const contentRange = upstreamRes.headers.get("content-range");
    if (contentRange) headers.set("Content-Range", contentRange);
    const acceptRanges = upstreamRes.headers.get("accept-ranges");
    if (acceptRanges) headers.set("Accept-Ranges", acceptRanges);

    await recordApiV1Log({
      userId: auth.ctx.userId,
      apiKeyId: auth.ctx.apiKeyId,
      method: auth.ctx.method,
      endpoint: auth.ctx.endpoint,
      statusCode: upstreamRes.status,
      latencyMs: Date.now() - auth.ctx.startedAtMs,
      ipAddress: auth.ctx.ipAddress,
      userAgent: auth.ctx.userAgent,
    });

    return new NextResponse(upstreamRes.body, {
      status: upstreamRes.status,
      headers,
    });
  } catch (err) {
    return jsonApiV1(
      auth.ctx,
      {
        error: err instanceof Error ? err.message : "Failed to stream file.",
        code: "stream_error",
      },
      502,
      "stream_error"
    );
  }
}
