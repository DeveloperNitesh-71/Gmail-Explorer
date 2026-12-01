import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  ApiKeySafe,
  AttachmentRecord,
  ConnectedAccountSafe,
  EmailRecord,
  FileCategory,
  FileRecord,
  FolderRecord,
  StorageStatistics,
} from "@/types/database";
import type { ExplorerItem } from "@/lib/explorer/format";
import {
  computeFileTypeDistribution,
  computeStorageBreakdown,
  type AccountStorageBreakdown,
  type AggregateStorageSummary,
  type FileTypeStat,
} from "@/lib/analytics/storage";

export interface VirtualDriveSummary {
  account: ConnectedAccountSafe;
  storage: StorageStatistics | null;
}

export interface HomeDashboardData {
  accounts: ConnectedAccountSafe[];
  storageStats: StorageStatistics[];
  storageSummary: AggregateStorageSummary;
  accountBreakdowns: AccountStorageBreakdown[];
  fileTypeDistribution: FileTypeStat[];
  totalLimitBytes: number | null;
  hasUnlimitedAccount: boolean;
  totalUsedBytes: number;
  totalDriveUsedBytes: number;
  totalAvailableBytes: number | null;
  recentFiles: ExplorerItem[];
  recentlyUploadedFiles: ExplorerItem[];
  recentEmails: EmailRecord[];
  categoryCounts: {
    allFiles: number;
    pictures: number;
    videos: number;
    documents: number;
    audio: number;
    attachments: number;
  };
}

export async function getConnectedAccountsForUser(
  userId: string
): Promise<ConnectedAccountSafe[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("connected_accounts_safe")
    .select("*")
    .eq("user_id", userId)
    .neq("status", "disconnected")
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[queries] Failed to load connected_accounts_safe:", error.message);
  }

  return (data as ConnectedAccountSafe[] | null) ?? [];
}

export async function getStorageStatisticsForUser(
  userId: string
): Promise<StorageStatistics[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("storage_statistics")
    .select("*")
    .eq("user_id", userId);

  if (error) {
    console.error("[queries] Failed to load storage_statistics:", error.message);
  }

  return (data as StorageStatistics[] | null) ?? [];
}

export async function getVirtualDrivesForUser(
  userId: string
): Promise<VirtualDriveSummary[]> {
  const [accounts, stats] = await Promise.all([
    getConnectedAccountsForUser(userId),
    getStorageStatisticsForUser(userId),
  ]);

  const statsByAccount = new Map(
    stats.map((s) => [s.connected_account_id, s])
  );

  return accounts.map((account) => ({
    account,
    storage: statsByAccount.get(account.id) ?? null,
  }));
}

function mapFileToExplorerItem(
  file: FileRecord,
  accountEmailById: Map<string, string>,
  favoriteFileIds: Set<string>
): ExplorerItem {
  return {
    id: file.id,
    kind: "file",
    name: file.name,
    mimeType: file.mime_type,
    category: file.file_category,
    sizeBytes: file.size_bytes,
    modifiedAt: file.external_modified_at ?? file.synced_at,
    accountId: file.connected_account_id,
    accountEmail: accountEmailById.get(file.connected_account_id) ?? "Unknown account",
    sourceProvider: file.source_provider,
    hasThumbnail: file.has_thumbnail,
    isGoogleNative: file.is_google_native,
    isTrashed: file.is_trashed,
    isFavorite: favoriteFileIds.has(file.id),
    ownedByMe: file.owned_by_me,
    canRename: file.can_rename,
    canTrash: file.can_trash,
    canDelete: file.can_delete,
    canDownload: file.can_download,
    width: file.width,
    height: file.height,
    durationMs: file.duration_ms,
    cameraMake: file.camera_make,
    cameraModel: file.camera_model,
    mediaTakenAt: file.media_taken_at,
  };
}

function mapFolderToExplorerItem(
  folder: FolderRecord,
  accountEmailById: Map<string, string>,
  favoriteFolderIds: Set<string>
): ExplorerItem {
  return {
    id: folder.id,
    kind: "folder",
    name: folder.name,
    mimeType: "application/vnd.google-apps.folder",
    category: "folder",
    sizeBytes: 0,
    modifiedAt: folder.drive_modified_at ?? folder.synced_at,
    accountId: folder.connected_account_id,
    accountEmail: accountEmailById.get(folder.connected_account_id) ?? "Unknown account",
    sourceProvider: "google_drive",
    isTrashed: folder.is_trashed,
    isFavorite: favoriteFolderIds.has(folder.id),
    canRename: folder.can_rename,
    canTrash: true,
    canDelete: folder.can_delete,
    canDownload: false,
  };
}

export async function getHomeDashboardData(
  userId: string
): Promise<HomeDashboardData> {
  const supabase = await createSupabaseServerClient();

  const [
    accounts,
    storageStats,
    recentFilesRes,
    uploadedFilesRes,
    recentEmailsRes,
    allFileStatsRes,
    attachmentsRes,
  ] = await Promise.all([
    getConnectedAccountsForUser(userId),
    getStorageStatisticsForUser(userId),
    supabase
      .from("files")
      .select("*")
      .eq("user_id", userId)
      .eq("is_trashed", false)
      .order("external_modified_at", { ascending: false, nullsFirst: false })
      .limit(10),
    supabase
      .from("files")
      .select("*")
      .eq("user_id", userId)
      .eq("is_trashed", false)
      .eq("uploaded_via_app", true)
      .order("synced_at", { ascending: false })
      .limit(8),
    supabase
      .from("emails")
      .select("*")
      .eq("user_id", userId)
      .eq("is_trash", false)
      .eq("is_spam", false)
      .order("internal_date", { ascending: false })
      .limit(8),
    supabase
      .from("files")
      .select("file_category, size_bytes")
      .eq("user_id", userId)
      .eq("is_trashed", false)
      .limit(10000),
    supabase
      .from("attachments")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
  ]);

  const emailMap = new Map(accounts.map((a) => [a.id, a.email]));
  const recentFiles = ((recentFilesRes.data as FileRecord[] | null) ?? []).map(
    (f) => mapFileToExplorerItem(f, emailMap, new Set())
  );
  const recentlyUploadedFiles = (
    (uploadedFilesRes.data as FileRecord[] | null) ?? []
  ).map((f) => mapFileToExplorerItem(f, emailMap, new Set()));

  const statsByAccount = new Map(
    storageStats.map((s) => [s.connected_account_id, s])
  );
  const { summary: storageSummary, accounts: accountBreakdowns } =
    computeStorageBreakdown(
      accounts.map((account) => ({
        account,
        storage: statsByAccount.get(account.id) ?? null,
      }))
    );

  const fileStatRows =
    (allFileStatsRes.data as Array<{
      file_category: FileCategory;
      size_bytes: number;
    }> | null) ?? [];
  const fileTypeDistribution = computeFileTypeDistribution(fileStatRows);

  const countByCat = new Map(
    fileTypeDistribution.map((stat) => [stat.category, stat.count])
  );

  return {
    accounts,
    storageStats,
    storageSummary,
    accountBreakdowns,
    fileTypeDistribution,
    totalLimitBytes: storageSummary.totalLimitBytes,
    hasUnlimitedAccount: storageSummary.hasUnlimitedAccount,
    totalUsedBytes: storageSummary.totalUsedBytes,
    totalDriveUsedBytes: storageSummary.totalDriveUsedBytes,
    totalAvailableBytes: storageSummary.totalAvailableBytes,
    recentFiles,
    recentlyUploadedFiles,
    recentEmails: (recentEmailsRes.data as EmailRecord[] | null) ?? [],
    categoryCounts: {
      allFiles: fileStatRows.length,
      pictures: countByCat.get("image") ?? 0,
      videos: countByCat.get("video") ?? 0,
      documents:
        (countByCat.get("document") ?? 0) +
        (countByCat.get("google_native") ?? 0),
      audio: countByCat.get("audio") ?? 0,
      attachments: attachmentsRes.count ?? 0,
    },
  };
}

export async function getExplorerItemsForUser(
  userId: string,
  options: {
    mode: "all" | "category" | "favorites" | "trash";
    categories?: FileCategory[];
    includeFolders?: boolean;
  }
): Promise<{ items: ExplorerItem[]; accounts: ConnectedAccountSafe[] }> {
  const supabase = await createSupabaseServerClient();
  const accounts = await getConnectedAccountsForUser(userId);
  const emailMap = new Map(accounts.map((a) => [a.id, a.email]));

  const { data: favRows } = await supabase
    .from("favorites")
    .select("file_id, folder_id")
    .eq("user_id", userId);

  const favFileIds = new Set(
    (favRows ?? [])
      .map((r) => r.file_id as string | null)
      .filter((id): id is string => Boolean(id))
  );
  const favFolderIds = new Set(
    (favRows ?? [])
      .map((r) => r.folder_id as string | null)
      .filter((id): id is string => Boolean(id))
  );

  let filesQuery = supabase.from("files").select("*").eq("user_id", userId);

  if (options.mode === "trash") {
    filesQuery = filesQuery.eq("is_trashed", true);
  } else {
    filesQuery = filesQuery.eq("is_trashed", false);
  }

  if (options.mode === "category" && options.categories?.length) {
    filesQuery = filesQuery.in("file_category", options.categories);
  }

  if (options.mode === "favorites") {
    if (favFileIds.size === 0 && favFolderIds.size === 0) {
      return { items: [], accounts };
    }
    if (favFileIds.size > 0) {
      filesQuery = filesQuery.in("id", Array.from(favFileIds));
    } else {
      filesQuery = filesQuery.limit(0);
    }
  }

  const { data: fileRows } = await filesQuery
    .order("external_modified_at", { ascending: false, nullsFirst: false })
    .limit(200);

  let folderRows: FolderRecord[] = [];
  if (options.includeFolders) {
    let folderQuery = supabase
      .from("folders")
      .select("*")
      .eq("user_id", userId)
      .eq("is_root", false);

    if (options.mode === "trash") {
      folderQuery = folderQuery.eq("is_trashed", true);
    } else {
      folderQuery = folderQuery.eq("is_trashed", false);
    }

    if (options.mode === "favorites") {
      if (favFolderIds.size > 0) {
        folderQuery = folderQuery.in("id", Array.from(favFolderIds));
      } else {
        folderQuery = folderQuery.limit(0);
      }
    }

    const res = await folderQuery.order("name", { ascending: true }).limit(200);
    folderRows = (res.data as FolderRecord[] | null) ?? [];
  }

  const items: ExplorerItem[] = [
    ...folderRows.map((f) => mapFolderToExplorerItem(f, emailMap, favFolderIds)),
    ...((fileRows as FileRecord[] | null) ?? []).map((f) =>
      mapFileToExplorerItem(f, emailMap, favFileIds)
    ),
  ];

  return { items, accounts };
}

export async function getEmailsForUser(userId: string): Promise<{
  emails: EmailRecord[];
  accounts: ConnectedAccountSafe[];
}> {
  const supabase = await createSupabaseServerClient();
  const [accounts, emailsRes] = await Promise.all([
    getConnectedAccountsForUser(userId),
    supabase
      .from("emails")
      .select("*")
      .eq("user_id", userId)
      .order("internal_date", { ascending: false })
      .limit(100),
  ]);

  return {
    accounts,
    emails: (emailsRes.data as EmailRecord[] | null) ?? [],
  };
}

export async function getAttachmentsForUser(userId: string): Promise<{
  attachments: AttachmentRecord[];
  accounts: ConnectedAccountSafe[];
}> {
  const supabase = await createSupabaseServerClient();
  const [accounts, attachmentsRes] = await Promise.all([
    getConnectedAccountsForUser(userId),
    supabase
      .from("attachments")
      .select("*")
      .eq("user_id", userId)
      .order("email_date", { ascending: false })
      .limit(100),
  ]);

  return {
    accounts,
    attachments: (attachmentsRes.data as AttachmentRecord[] | null) ?? [],
  };
}

export async function getApiKeysForUser(userId: string): Promise<ApiKeySafe[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("api_keys_safe")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  return (data as ApiKeySafe[] | null) ?? [];
}

export interface VirtualDriveFolderView {
  account: ConnectedAccountSafe;
  storage: StorageStatistics | null;
  currentFolder: FolderRecord | null;
  breadcrumbs: Array<{ id: string; name: string; isRoot: boolean }>;
  items: ExplorerItem[];
}

export async function getVirtualDriveFolderContents(
  userId: string,
  accountId: string,
  folderUuid?: string
): Promise<VirtualDriveFolderView | null> {
  const supabase = await createSupabaseServerClient();

  const { data: account } = await supabase
    .from("connected_accounts_safe")
    .select("*")
    .eq("id", accountId)
    .eq("user_id", userId)
    .neq("status", "disconnected")
    .maybeSingle<ConnectedAccountSafe>();

  if (!account) {
    return null;
  }

  const [{ data: storage }, { data: allAccountFolders }, { data: favRows }] =
    await Promise.all([
      supabase
        .from("storage_statistics")
        .select("*")
        .eq("connected_account_id", accountId)
        .eq("user_id", userId)
        .maybeSingle<StorageStatistics>(),
      supabase
        .from("folders")
        .select("*")
        .eq("connected_account_id", accountId)
        .eq("user_id", userId)
        .eq("is_trashed", false)
        .order("name", { ascending: true }),
      supabase
        .from("favorites")
        .select("file_id, folder_id")
        .eq("user_id", userId)
        .eq("connected_account_id", accountId),
    ]);

  const folders = (allAccountFolders as FolderRecord[] | null) ?? [];
  const folderById = new Map(folders.map((f) => [f.id, f]));
  const rootFolder = folders.find((f) => f.is_root) ?? null;

  const targetFolder = folderUuid
    ? (folderById.get(folderUuid) ?? null)
    : rootFolder;

  // Build breadcrumb trail from root down to targetFolder with cycle guard
  const breadcrumbs: Array<{ id: string; name: string; isRoot: boolean }> = [];
  if (targetFolder) {
    const visited = new Set<string>();
    let cursor: FolderRecord | undefined = targetFolder;
    while (cursor && !visited.has(cursor.id)) {
      visited.add(cursor.id);
      breadcrumbs.unshift({
        id: cursor.id,
        name: cursor.is_root ? "My Drive" : cursor.name,
        isRoot: cursor.is_root,
      });
      cursor = cursor.parent_folder_id
        ? folderById.get(cursor.parent_folder_id)
        : undefined;
    }
  }

  const favFileIds = new Set(
    (favRows ?? [])
      .map((r) => r.file_id as string | null)
      .filter((id): id is string => Boolean(id))
  );
  const favFolderIds = new Set(
    (favRows ?? [])
      .map((r) => r.folder_id as string | null)
      .filter((id): id is string => Boolean(id))
  );

  const childFolders = targetFolder
    ? folders.filter(
        (f) => !f.is_root && f.parent_folder_id === targetFolder.id
      )
    : [];

  let childFiles: FileRecord[] = [];
  if (targetFolder) {
    const { data: filesData } = await supabase
      .from("files")
      .select("*")
      .eq("user_id", userId)
      .eq("connected_account_id", accountId)
      .eq("source_provider", "google_drive")
      .eq("folder_id", targetFolder.id)
      .eq("is_trashed", false)
      .order("name", { ascending: true })
      .limit(500);
    childFiles = (filesData as FileRecord[] | null) ?? [];
  }

  const emailMap = new Map([[account.id, account.email]]);
  const items: ExplorerItem[] = [
    ...childFolders.map((f) => mapFolderToExplorerItem(f, emailMap, favFolderIds)),
    ...childFiles.map((f) => mapFileToExplorerItem(f, emailMap, favFileIds)),
  ];

  return {
    account,
    storage: storage ?? null,
    currentFolder: targetFolder,
    breadcrumbs,
    items,
  };
}
