import "server-only";
import type { FileCategory } from "@/types/database";
import {
  GOOGLE_NATIVE_EXPORTS,
  type GoogleNativeExportTarget,
} from "@/lib/explorer/format";

export { GOOGLE_NATIVE_EXPORTS, type GoogleNativeExportTarget };

export const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
export const DRIVE_SHORTCUT_MIME = "application/vnd.google-apps.shortcut";

const DRIVE_FILE_FIELDS =
  "id,name,mimeType,parents,size,md5Checksum,webViewLink,hasThumbnail,thumbnailLink,trashed,starred,ownedByMe,createdTime,modifiedTime,capabilities(canEdit,canRename,canTrash,canDelete,canDownload,canAddChildren),imageMediaMetadata(width,height,time,cameraMake,cameraModel),videoMediaMetadata(width,height,durationMillis)";

export interface DriveApiFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  size?: string;
  md5Checksum?: string;
  webViewLink?: string;
  hasThumbnail?: boolean;
  thumbnailLink?: string;
  trashed?: boolean;
  starred?: boolean;
  ownedByMe?: boolean;
  createdTime?: string;
  modifiedTime?: string;
  capabilities?: {
    canEdit?: boolean;
    canRename?: boolean;
    canTrash?: boolean;
    canDelete?: boolean;
    canDownload?: boolean;
    canAddChildren?: boolean;
  };
  imageMediaMetadata?: {
    width?: number;
    height?: number;
    time?: string;
    cameraMake?: string;
    cameraModel?: string;
  };
  videoMediaMetadata?: {
    width?: number;
    height?: number;
    durationMillis?: string;
  };
}

export interface DriveListResponse {
  nextPageToken?: string;
  files?: DriveApiFile[];
}

export interface DriveChangesResponse {
  nextPageToken?: string;
  newStartPageToken?: string;
  changes?: Array<{
    fileId: string;
    removed?: boolean;
    file?: DriveApiFile;
  }>;
}

export function getDefaultExportTarget(
  mimeType: string
): GoogleNativeExportTarget | null {
  return GOOGLE_NATIVE_EXPORTS[mimeType]?.[0] ?? null;
}

export function classifyDriveFile(mimeType: string): {
  category: FileCategory;
  isGoogleNative: boolean;
} {
  if (mimeType.startsWith("application/vnd.google-apps.")) {
    return { category: "google_native", isGoogleNative: true };
  }
  if (mimeType.startsWith("image/")) {
    return { category: "image", isGoogleNative: false };
  }
  if (mimeType.startsWith("video/")) {
    return { category: "video", isGoogleNative: false };
  }
  if (mimeType.startsWith("audio/")) {
    return { category: "audio", isGoogleNative: false };
  }
  if (
    mimeType === "application/pdf" ||
    mimeType.includes("word") ||
    mimeType.includes("officedocument") ||
    mimeType.includes("msword") ||
    mimeType.includes("excel") ||
    mimeType.includes("powerpoint") ||
    mimeType.startsWith("text/")
  ) {
    return { category: "document", isGoogleNative: false };
  }
  if (
    mimeType.includes("zip") ||
    mimeType.includes("tar") ||
    mimeType.includes("rar") ||
    mimeType.includes("7z") ||
    mimeType.includes("gzip") ||
    mimeType.includes("compressed")
  ) {
    return { category: "archive", isGoogleNative: false };
  }
  return { category: "other", isGoogleNative: false };
}

export class DriveApiError extends Error {
  readonly status: number;
  readonly reason?: string;
  constructor(status: number, message: string, reason?: string) {
    super(message);
    this.name = "DriveApiError";
    this.status = status;
    this.reason = reason;
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchDriveWithRetry(
  url: string,
  accessToken: string,
  init: RequestInit = {},
  attempt = 0
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);

  const res = await fetch(url, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (
    attempt < 3 &&
    (res.status === 429 || res.status === 500 || res.status === 502 || res.status === 503)
  ) {
    const jitter = Math.floor(Math.random() * 250);
    await sleep(400 * Math.pow(2, attempt) + jitter);
    return fetchDriveWithRetry(url, accessToken, init, attempt + 1);
  }

  return res;
}

async function parseDriveJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason as string | undefined;
    const message =
      (data?.error?.message as string | undefined) ??
      `Google Drive API error (${res.status})`;
    throw new DriveApiError(res.status, message, reason);
  }
  return data as T;
}

export async function getDriveRootFolder(accessToken: string): Promise<{
  id: string;
  name: string;
}> {
  const res = await fetchDriveWithRetry(
    "https://www.googleapis.com/drive/v3/files/root?fields=id,name",
    accessToken
  );
  return parseDriveJson<{ id: string; name: string }>(res);
}

export async function listDriveFilesPage(
  accessToken: string,
  pageToken?: string
): Promise<DriveListResponse> {
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.searchParams.set("pageSize", "200");
  url.searchParams.set("spaces", "drive");
  url.searchParams.set("corpora", "user");
  url.searchParams.set("fields", `nextPageToken,files(${DRIVE_FILE_FIELDS})`);
  if (pageToken) {
    url.searchParams.set("pageToken", pageToken);
  }

  const res = await fetchDriveWithRetry(url.toString(), accessToken);
  return parseDriveJson<DriveListResponse>(res);
}

export async function getDriveChangesStartPageToken(
  accessToken: string
): Promise<string> {
  const res = await fetchDriveWithRetry(
    "https://www.googleapis.com/drive/v3/changes/startPageToken?spaces=drive",
    accessToken
  );
  const data = await parseDriveJson<{ startPageToken: string }>(res);
  return data.startPageToken;
}

export async function listDriveChangesPage(
  accessToken: string,
  pageToken: string
): Promise<DriveChangesResponse> {
  const url = new URL("https://www.googleapis.com/drive/v3/changes");
  url.searchParams.set("pageToken", pageToken);
  url.searchParams.set("pageSize", "200");
  url.searchParams.set("spaces", "drive");
  url.searchParams.set("includeRemoved", "true");
  url.searchParams.set(
    "fields",
    `nextPageToken,newStartPageToken,changes(fileId,removed,file(${DRIVE_FILE_FIELDS}))`
  );

  const res = await fetchDriveWithRetry(url.toString(), accessToken);
  return parseDriveJson<DriveChangesResponse>(res);
}

export async function getDriveFileMetadata(
  accessToken: string,
  driveFileId: string
): Promise<DriveApiFile> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`
  );
  url.searchParams.set("fields", DRIVE_FILE_FIELDS);
  const res = await fetchDriveWithRetry(url.toString(), accessToken);
  return parseDriveJson<DriveApiFile>(res);
}

export async function fetchDriveMediaStream(
  accessToken: string,
  driveFileId: string,
  rangeHeader?: string | null
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }

  return fetchDriveWithRetry(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    accessToken,
    { headers }
  );
}

export async function exportGoogleNativeMedia(
  accessToken: string,
  driveFileId: string,
  exportMimeType: string
): Promise<Response> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}/export`
  );
  url.searchParams.set("mimeType", exportMimeType);
  return fetchDriveWithRetry(url.toString(), accessToken);
}

export async function fetchDriveThumbnailResponse(
  accessToken: string,
  driveFileId: string
): Promise<Response | null> {
  const meta = await getDriveFileMetadata(accessToken, driveFileId);
  if (!meta.thumbnailLink) {
    return null;
  }

  return fetchDriveWithRetry(meta.thumbnailLink, accessToken);
}

export async function patchDriveFileMetadata(
  accessToken: string,
  driveFileId: string,
  patch: { trashed?: boolean; starred?: boolean; name?: string }
): Promise<DriveApiFile> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`
  );
  url.searchParams.set("fields", DRIVE_FILE_FIELDS);

  const res = await fetchDriveWithRetry(url.toString(), accessToken, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  return parseDriveJson<DriveApiFile>(res);
}

export async function deleteDriveFilePermanently(
  accessToken: string,
  driveFileId: string
): Promise<void> {
  const res = await fetchDriveWithRetry(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`,
    accessToken,
    { method: "DELETE" }
  );

  if (!res.ok && res.status !== 204 && res.status !== 404) {
    await parseDriveJson(res);
  }
}

export async function moveDriveFile(
  accessToken: string,
  driveFileId: string,
  options: { addParentId: string; removeParentId?: string | null }
): Promise<DriveApiFile> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`
  );
  url.searchParams.set("fields", DRIVE_FILE_FIELDS);
  url.searchParams.set("addParents", options.addParentId);
  if (options.removeParentId) {
    url.searchParams.set("removeParents", options.removeParentId);
  }

  const res = await fetchDriveWithRetry(url.toString(), accessToken, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  return parseDriveJson<DriveApiFile>(res);
}

export async function copyDriveFile(
  accessToken: string,
  driveFileId: string,
  options?: { name?: string; parentDriveId?: string | null }
): Promise<DriveApiFile> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}/copy`
  );
  url.searchParams.set("fields", DRIVE_FILE_FIELDS);

  const payload: Record<string, unknown> = {};
  if (options?.name) payload.name = options.name;
  if (options?.parentDriveId) payload.parents = [options.parentDriveId];

  const res = await fetchDriveWithRetry(url.toString(), accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseDriveJson<DriveApiFile>(res);
}

export async function createDriveFolder(
  accessToken: string,
  options: { name: string; parentDriveId?: string | null }
): Promise<DriveApiFile> {
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.searchParams.set("fields", DRIVE_FILE_FIELDS);

  const payload: Record<string, unknown> = {
    name: options.name,
    mimeType: DRIVE_FOLDER_MIME,
  };
  if (options.parentDriveId) {
    payload.parents = [options.parentDriveId];
  }

  const res = await fetchDriveWithRetry(url.toString(), accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseDriveJson<DriveApiFile>(res);
}

export async function uploadFileToDriveResumable(
  accessToken: string,
  options: {
    name: string;
    mimeType: string;
    parentDriveId?: string | null;
    bytes: Uint8Array;
  }
): Promise<DriveApiFile> {
  const initUrl = new URL(
    "https://www.googleapis.com/upload/drive/v3/files"
  );
  initUrl.searchParams.set("uploadType", "resumable");
  initUrl.searchParams.set("fields", DRIVE_FILE_FIELDS);

  const metadata: Record<string, unknown> = {
    name: options.name,
    mimeType: options.mimeType,
  };
  if (options.parentDriveId) {
    metadata.parents = [options.parentDriveId];
  }

  const initRes = await fetchDriveWithRetry(initUrl.toString(), accessToken, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": options.mimeType,
      "X-Upload-Content-Length": String(options.bytes.byteLength),
    },
    body: JSON.stringify(metadata),
  });

  if (!initRes.ok) {
    await parseDriveJson(initRes);
  }

  const uploadUri = initRes.headers.get("location");
  if (!uploadUri) {
    throw new DriveApiError(502, "Google Drive did not return a resumable upload URI.");
  }

  const uploadRes = await fetchDriveWithRetry(uploadUri, accessToken, {
    method: "PUT",
    headers: {
      "Content-Type": options.mimeType,
      "Content-Length": String(options.bytes.byteLength),
    },
    body: Buffer.from(options.bytes),
  });

  return parseDriveJson<DriveApiFile>(uploadRes);
}
