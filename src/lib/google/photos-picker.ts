import "server-only";

export interface PhotosPickerSessionResponse {
  id: string;
  pickerUri: string;
  pollingConfig?: {
    pollInterval?: string;
    timeoutIn?: string;
  };
  expireTime: string;
  mediaItemsSet?: boolean;
}

export interface PickedMediaItem {
  id: string;
  createTime?: string;
  type?: "PHOTO" | "VIDEO" | "TYPE_UNSPECIFIED";
  mediaFile?: {
    baseUrl?: string;
    mimeType?: string;
    filename?: string;
    mediaFileMetadata?: {
      width?: number;
      height?: number;
      cameraMake?: string;
      cameraModel?: string;
      photoMetadata?: {
        focalLength?: number;
        apertureFNumber?: number;
        isoEquivalent?: number;
      };
      videoMetadata?: {
        fps?: number;
        processingStatus?: string;
      };
    };
  };
}

export class PhotosPickerApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "PhotosPickerApiError";
    this.status = status;
  }
}

async function parsePickerJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      (data?.error?.message as string | undefined) ??
      `Google Photos Picker API error (${res.status})`;
    throw new PhotosPickerApiError(res.status, message);
  }
  return data as T;
}

export async function createPhotosPickerSession(
  accessToken: string
): Promise<PhotosPickerSessionResponse> {
  const res = await fetch("https://photospicker.googleapis.com/v1/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
    cache: "no-store",
  });
  return parsePickerJson<PhotosPickerSessionResponse>(res);
}

export async function getPhotosPickerSession(
  accessToken: string,
  sessionId: string
): Promise<PhotosPickerSessionResponse> {
  const res = await fetch(
    `https://photospicker.googleapis.com/v1/sessions/${encodeURIComponent(sessionId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  return parsePickerJson<PhotosPickerSessionResponse>(res);
}

export async function listAllPickedMediaItems(
  accessToken: string,
  sessionId: string
): Promise<PickedMediaItem[]> {
  const collected: PickedMediaItem[] = [];
  let pageToken: string | undefined;
  let pages = 0;

  do {
    const url = new URL("https://photospicker.googleapis.com/v1/mediaItems");
    url.searchParams.set("sessionId", sessionId);
    url.searchParams.set("pageSize", "100");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });

    const data = await parsePickerJson<{
      mediaItems?: PickedMediaItem[];
      nextPageToken?: string;
    }>(res);

    if (data.mediaItems?.length) {
      collected.push(...data.mediaItems);
    }
    pageToken = data.nextPageToken;
    pages += 1;
  } while (pageToken && pages < 20);

  return collected;
}

/**
 * Constructs an authorized Google Photos Picker delivery URL for thumbnails,
 * full-resolution photos, or video streams.
 */
export function buildPhotosMediaFetchUrl(
  baseUrl: string,
  options: { mode: "thumbnail" | "preview" | "download"; isVideo: boolean }
): string {
  const clean = baseUrl.split("=")[0] ?? baseUrl;
  if (options.mode === "thumbnail") {
    return `${clean}=w480-h480-c`;
  }
  if (options.isVideo) {
    return `${clean}=dv`;
  }
  return `${clean}=d`;
}

export function mapPickedMediaItemToFileRow(
  userId: string,
  accountId: string,
  item: PickedMediaItem,
  expireTimeIso: string
) {
  const mimeType =
    item.mediaFile?.mimeType ||
    (item.type === "VIDEO" ? "video/mp4" : "image/jpeg");
  const isVideo =
    item.type === "VIDEO" || mimeType.toLowerCase().startsWith("video/");
  const fallbackName = `${isVideo ? "PhotoVideo" : "Photo"}_${item.id.slice(0, 8)}.${
    mimeType.split("/")[1]?.split(";")[0] ?? (isVideo ? "mp4" : "jpg")
  }`;

  return {
    user_id: userId,
    connected_account_id: accountId,
    source_provider: "google_photos" as const,
    external_file_id: item.id,
    folder_id: null,
    parent_drive_id: null,
    name: item.mediaFile?.filename || fallbackName,
    mime_type: mimeType,
    file_category: isVideo ? ("video" as const) : ("image" as const),
    size_bytes: 0, // Picker API metadata does not expose byte length upfront
    is_google_native: false,
    web_view_link: item.mediaFile?.baseUrl ?? null,
    has_thumbnail: Boolean(item.mediaFile?.baseUrl),
    thumbnail_expires_at: expireTimeIso,
    width: item.mediaFile?.mediaFileMetadata?.width ?? null,
    height: item.mediaFile?.mediaFileMetadata?.height ?? null,
    camera_make: item.mediaFile?.mediaFileMetadata?.cameraMake ?? null,
    camera_model: item.mediaFile?.mediaFileMetadata?.cameraModel ?? null,
    media_taken_at: item.createTime ?? null,
    owned_by_me: true,
    can_edit: false,
    can_rename: false,
    can_trash: false,
    can_delete: false,
    can_download: Boolean(item.mediaFile?.baseUrl),
    is_trashed: false,
    external_created_at: item.createTime ?? null,
    external_modified_at: item.createTime ?? null,
    synced_at: new Date().toISOString(),
  };
}
