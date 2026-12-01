export type AccountStatus =
  | "active"
  | "syncing"
  | "needs_reauth"
  | "revoked"
  | "error"
  | "disconnected";

export type FileSourceProvider = "google_drive" | "google_photos";

export type FileCategory =
  | "image"
  | "video"
  | "document"
  | "audio"
  | "archive"
  | "google_native"
  | "other";

export type AttachmentCategory =
  | "image"
  | "video"
  | "pdf"
  | "document"
  | "audio"
  | "archive"
  | "other";

export type SyncJobType =
  | "initial_drive"
  | "incremental_drive"
  | "initial_gmail"
  | "incremental_gmail"
  | "storage_quota"
  | "photos_picker";

export type SyncStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  theme_preference: "light" | "dark" | "system";
  default_view_mode: "grid" | "list";
  created_at: string;
  updated_at: string;
}

/**
 * Non-sensitive projection matching public.connected_accounts_safe.
 * Encrypted OAuth tokens are never exposed to client code.
 */
export interface ConnectedAccountSafe {
  id: string;
  user_id: string;
  google_user_id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  account_label: string | null;
  granted_scopes: string[];
  status: AccountStatus;
  last_error_code: string | null;
  last_error_message: string | null;
  last_drive_sync_at: string | null;
  last_gmail_sync_at: string | null;
  last_quota_sync_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StorageStatistics {
  id: string;
  user_id: string;
  connected_account_id: string;
  total_limit_bytes: number | null;
  total_used_bytes: number;
  drive_used_bytes: number;
  drive_trash_bytes: number;
  available_bytes: number | null;
  is_unlimited: boolean;
  file_count: number;
  folder_count: number;
  captured_at: string;
}

export interface FolderRecord {
  id: string;
  user_id: string;
  connected_account_id: string;
  drive_folder_id: string;
  parent_drive_id: string | null;
  parent_folder_id: string | null;
  name: string;
  is_root: boolean;
  is_trashed: boolean;
  is_starred_in_drive: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_rename: boolean;
  can_add_children: boolean;
  drive_created_at: string | null;
  drive_modified_at: string | null;
  synced_at: string;
}

export interface FileRecord {
  id: string;
  user_id: string;
  connected_account_id: string;
  source_provider: FileSourceProvider;
  external_file_id: string;
  folder_id: string | null;
  parent_drive_id: string | null;
  name: string;
  mime_type: string;
  file_category: FileCategory;
  size_bytes: number;
  is_google_native: boolean;
  md5_checksum: string | null;
  web_view_link: string | null;
  has_thumbnail: boolean;
  thumbnail_expires_at: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  camera_make: string | null;
  camera_model: string | null;
  media_taken_at: string | null;
  owned_by_me: boolean;
  can_edit: boolean;
  can_rename: boolean;
  can_trash: boolean;
  can_delete: boolean;
  can_download: boolean;
  is_trashed: boolean;
  uploaded_via_app: boolean;
  external_created_at: string | null;
  external_modified_at: string | null;
  synced_at: string;
}

export interface EmailAddressEntry {
  name?: string | null;
  email: string;
}

export interface EmailRecord {
  id: string;
  user_id: string;
  connected_account_id: string;
  gmail_message_id: string;
  gmail_thread_id: string;
  subject: string;
  snippet: string | null;
  from_name: string | null;
  from_email: string;
  to_addresses: EmailAddressEntry[];
  cc_addresses: EmailAddressEntry[];
  bcc_addresses: EmailAddressEntry[];
  label_ids: string[];
  is_read: boolean;
  is_starred: boolean;
  is_important: boolean;
  is_sent: boolean;
  is_draft: boolean;
  is_spam: boolean;
  is_trash: boolean;
  has_attachments: boolean;
  size_estimate: number | null;
  internal_date: string;
  synced_at: string;
}

export interface AttachmentRecord {
  id: string;
  user_id: string;
  connected_account_id: string;
  email_id: string;
  gmail_message_id: string;
  gmail_attachment_id: string;
  part_id: string;
  filename: string;
  mime_type: string;
  attachment_category: AttachmentCategory;
  size_bytes: number;
  is_inline: boolean;
  content_id: string | null;
  email_subject: string | null;
  sender_email: string | null;
  email_date: string;
  synced_at: string;
}

export interface ApiKeySafe {
  id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  rate_limit_per_min: number;
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface ApiLogRecord {
  id: number;
  user_id: string;
  api_key_id: string | null;
  method: string;
  endpoint: string;
  status_code: number;
  latency_ms: number;
  ip_address: string | null;
  user_agent: string | null;
  error_code: string | null;
  created_at: string;
}
