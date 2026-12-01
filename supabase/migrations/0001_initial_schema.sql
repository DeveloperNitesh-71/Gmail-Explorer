-- ============================================================================
-- 0001_initial_schema.sql
-- Unified Cloud Explorer: Core normalized tables, search vectors & indexes
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Domain Enums
DO $$ BEGIN
    CREATE TYPE public.account_status AS ENUM (
        'active',
        'syncing',
        'needs_reauth',
        'revoked',
        'error',
        'disconnected'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.file_source_provider AS ENUM (
        'google_drive',
        'google_photos'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.sync_job_type AS ENUM (
        'initial_drive',
        'incremental_drive',
        'initial_gmail',
        'incremental_gmail',
        'storage_quota',
        'photos_picker'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE public.sync_status AS ENUM (
        'queued',
        'running',
        'completed',
        'failed',
        'cancelled'
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. USERS (1:1 profile linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT,
    avatar_url TEXT,
    theme_preference TEXT NOT NULL DEFAULT 'system'
        CHECK (theme_preference IN ('light', 'dark', 'system')),
    default_view_mode TEXT NOT NULL DEFAULT 'grid'
        CHECK (default_view_mode IN ('grid', 'list')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. CONNECTED_ACCOUNTS (Google OAuth accounts per user)
CREATE TABLE IF NOT EXISTS public.connected_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    google_user_id TEXT NOT NULL,
    email TEXT NOT NULL,
    display_name TEXT,
    avatar_url TEXT,
    account_label TEXT,
    granted_scopes TEXT[] NOT NULL DEFAULT '{}',
    -- AES-256-GCM encrypted token payloads (strictly server-only)
    encrypted_access_token TEXT,
    access_token_iv TEXT,
    access_token_tag TEXT,
    access_token_expires_at TIMESTAMPTZ,
    encrypted_refresh_token TEXT NOT NULL,
    refresh_token_iv TEXT NOT NULL,
    refresh_token_tag TEXT NOT NULL,
    encryption_key_version SMALLINT NOT NULL DEFAULT 1,
    -- Account & synchronization cursors
    status public.account_status NOT NULL DEFAULT 'active',
    last_error_code TEXT,
    last_error_message TEXT,
    drive_start_page_token TEXT,
    gmail_history_id TEXT,
    last_drive_sync_at TIMESTAMPTZ,
    last_gmail_sync_at TIMESTAMPTZ,
    last_quota_sync_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, google_user_id)
);

-- 3. STORAGE_STATISTICS (Real Drive about.get snapshots per connected account)
CREATE TABLE IF NOT EXISTS public.storage_statistics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    connected_account_id UUID NOT NULL REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    total_limit_bytes BIGINT,          -- NULL for unlimited Workspace quotas
    total_used_bytes BIGINT NOT NULL DEFAULT 0,
    drive_used_bytes BIGINT NOT NULL DEFAULT 0,
    drive_trash_bytes BIGINT NOT NULL DEFAULT 0,
    available_bytes BIGINT,            -- NULL when total_limit_bytes is NULL
    is_unlimited BOOLEAN NOT NULL DEFAULT FALSE,
    file_count INTEGER NOT NULL DEFAULT 0,
    folder_count INTEGER NOT NULL DEFAULT 0,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (connected_account_id)
);

-- 4. FOLDERS (Original Google Drive folder hierarchy per account)
CREATE TABLE IF NOT EXISTS public.folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    connected_account_id UUID NOT NULL REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    drive_folder_id TEXT NOT NULL,
    parent_drive_id TEXT,
    parent_folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    is_root BOOLEAN NOT NULL DEFAULT FALSE,
    is_trashed BOOLEAN NOT NULL DEFAULT FALSE,
    is_starred_in_drive BOOLEAN NOT NULL DEFAULT FALSE,
    can_edit BOOLEAN NOT NULL DEFAULT TRUE,
    can_delete BOOLEAN NOT NULL DEFAULT FALSE,
    can_rename BOOLEAN NOT NULL DEFAULT TRUE,
    can_add_children BOOLEAN NOT NULL DEFAULT TRUE,
    drive_created_at TIMESTAMPTZ,
    drive_modified_at TIMESTAMPTZ,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (connected_account_id, drive_folder_id)
);

-- 5. FILES (Drive files + Google Photos Picker selected media)
CREATE TABLE IF NOT EXISTS public.files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    connected_account_id UUID NOT NULL REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    source_provider public.file_source_provider NOT NULL DEFAULT 'google_drive',
    external_file_id TEXT NOT NULL,
    folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
    parent_drive_id TEXT,
    name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_category TEXT NOT NULL DEFAULT 'other'
        CHECK (file_category IN ('image', 'video', 'document', 'audio', 'archive', 'google_native', 'other')),
    size_bytes BIGINT NOT NULL DEFAULT 0,
    is_google_native BOOLEAN NOT NULL DEFAULT FALSE,
    md5_checksum TEXT,
    web_view_link TEXT,
    has_thumbnail BOOLEAN NOT NULL DEFAULT FALSE,
    thumbnail_expires_at TIMESTAMPTZ,
    -- Media metadata
    width INTEGER,
    height INTEGER,
    duration_ms BIGINT,
    camera_make TEXT,
    camera_model TEXT,
    media_taken_at TIMESTAMPTZ,
    -- Capabilities & flags
    owned_by_me BOOLEAN NOT NULL DEFAULT TRUE,
    can_edit BOOLEAN NOT NULL DEFAULT TRUE,
    can_rename BOOLEAN NOT NULL DEFAULT TRUE,
    can_trash BOOLEAN NOT NULL DEFAULT TRUE,
    can_delete BOOLEAN NOT NULL DEFAULT FALSE,
    can_download BOOLEAN NOT NULL DEFAULT TRUE,
    is_trashed BOOLEAN NOT NULL DEFAULT FALSE,
    uploaded_via_app BOOLEAN NOT NULL DEFAULT FALSE,
    external_created_at TIMESTAMPTZ,
    external_modified_at TIMESTAMPTZ,
    search_vector TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('simple'::regconfig, coalesce(name, '') || ' ' || coalesce(mime_type, ''))
    ) STORED,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (connected_account_id, source_provider, external_file_id)
);

-- 6. EMAILS (Gmail message metadata per connected account)
CREATE TABLE IF NOT EXISTS public.emails (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    connected_account_id UUID NOT NULL REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    gmail_message_id TEXT NOT NULL,
    gmail_thread_id TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '(No Subject)',
    snippet TEXT,
    from_name TEXT,
    from_email TEXT NOT NULL,
    to_addresses JSONB NOT NULL DEFAULT '[]'::JSONB,
    cc_addresses JSONB NOT NULL DEFAULT '[]'::JSONB,
    bcc_addresses JSONB NOT NULL DEFAULT '[]'::JSONB,
    label_ids TEXT[] NOT NULL DEFAULT '{}',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    is_starred BOOLEAN NOT NULL DEFAULT FALSE,
    is_important BOOLEAN NOT NULL DEFAULT FALSE,
    is_sent BOOLEAN NOT NULL DEFAULT FALSE,
    is_draft BOOLEAN NOT NULL DEFAULT FALSE,
    is_spam BOOLEAN NOT NULL DEFAULT FALSE,
    is_trash BOOLEAN NOT NULL DEFAULT FALSE,
    has_attachments BOOLEAN NOT NULL DEFAULT FALSE,
    size_estimate INTEGER,
    internal_date TIMESTAMPTZ NOT NULL,
    search_vector TSVECTOR GENERATED ALWAYS AS (
        to_tsvector(
            'simple'::regconfig,
            coalesce(subject, '') || ' ' ||
            coalesce(from_name, '') || ' ' ||
            coalesce(from_email, '') || ' ' ||
            coalesce(snippet, '')
        )
    ) STORED,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (connected_account_id, gmail_message_id)
);

-- 7. ATTACHMENTS (Gmail attachment metadata; binary downloaded on demand)
CREATE TABLE IF NOT EXISTS public.attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    connected_account_id UUID NOT NULL REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    email_id UUID NOT NULL REFERENCES public.emails(id) ON DELETE CASCADE,
    gmail_message_id TEXT NOT NULL,
    gmail_attachment_id TEXT NOT NULL,
    part_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    attachment_category TEXT NOT NULL DEFAULT 'other'
        CHECK (attachment_category IN ('image', 'video', 'pdf', 'document', 'audio', 'archive', 'other')),
    size_bytes BIGINT NOT NULL DEFAULT 0,
    is_inline BOOLEAN NOT NULL DEFAULT FALSE,
    content_id TEXT,
    email_subject TEXT,
    sender_email TEXT,
    email_date TIMESTAMPTZ NOT NULL,
    search_vector TSVECTOR GENERATED ALWAYS AS (
        to_tsvector(
            'simple'::regconfig,
            coalesce(filename, '') || ' ' ||
            coalesce(email_subject, '') || ' ' ||
            coalesce(sender_email, '')
        )
    ) STORED,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (email_id, part_id, gmail_attachment_id)
);

-- 8. FAVORITES (Polymorphic user bookmarks with strict target constraint)
CREATE TABLE IF NOT EXISTS public.favorites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    connected_account_id UUID NOT NULL REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    item_type TEXT NOT NULL CHECK (item_type IN ('file', 'folder', 'email', 'attachment')),
    file_id UUID REFERENCES public.files(id) ON DELETE CASCADE,
    folder_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
    email_id UUID REFERENCES public.emails(id) ON DELETE CASCADE,
    attachment_id UUID REFERENCES public.attachments(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT favorites_one_target_chk CHECK (
        num_nonnulls(file_id, folder_id, email_id, attachment_id) = 1
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_favorites_file ON public.favorites(user_id, file_id) WHERE file_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_favorites_folder ON public.favorites(user_id, folder_id) WHERE folder_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_favorites_email ON public.favorites(user_id, email_id) WHERE email_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_favorites_attachment ON public.favorites(user_id, attachment_id) WHERE attachment_id IS NOT NULL;

-- 9. SYNC_JOBS (Background synchronization queue)
CREATE TABLE IF NOT EXISTS public.sync_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    connected_account_id UUID NOT NULL REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    job_type public.sync_job_type NOT NULL,
    status public.sync_status NOT NULL DEFAULT 'queued',
    priority SMALLINT NOT NULL DEFAULT 5,
    cursor_token TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    locked_at TIMESTAMPTZ,
    locked_by TEXT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. SYNC_HISTORY (Immutable execution log for sync jobs)
CREATE TABLE IF NOT EXISTS public.sync_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    connected_account_id UUID NOT NULL REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    sync_job_id UUID REFERENCES public.sync_jobs(id) ON DELETE SET NULL,
    job_type public.sync_job_type NOT NULL,
    status public.sync_status NOT NULL,
    items_processed INTEGER NOT NULL DEFAULT 0,
    items_added INTEGER NOT NULL DEFAULT 0,
    items_updated INTEGER NOT NULL DEFAULT 0,
    items_deleted INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER,
    error_code TEXT,
    error_message TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ
);

-- 11. API_KEYS (Hashed developer API keys for /api/v1/*)
CREATE TABLE IF NOT EXISTS public.api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    scopes TEXT[] NOT NULL DEFAULT '{read:accounts,read:files,read:emails,read:storage}',
    rate_limit_per_min INTEGER NOT NULL DEFAULT 60 CHECK (rate_limit_per_min BETWEEN 1 AND 6000),
    last_used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. API_LOGS (Public REST API audit and latency telemetry)
CREATE TABLE IF NOT EXISTS public.api_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    api_key_id UUID REFERENCES public.api_keys(id) ON DELETE SET NULL,
    method TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    status_code SMALLINT NOT NULL,
    latency_ms INTEGER NOT NULL,
    ip_address INET,
    user_agent TEXT,
    error_code TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. OAUTH_STATES (Single-use CSRF state + encrypted PKCE verifier)
CREATE TABLE IF NOT EXISTS public.oauth_states (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    state_hash TEXT NOT NULL UNIQUE,
    code_verifier_encrypted TEXT NOT NULL,
    code_verifier_iv TEXT NOT NULL,
    code_verifier_tag TEXT NOT NULL,
    reconnect_account_id UUID REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. PHOTOS_PICKER_SESSIONS (Google Photos Picker API sessions)
CREATE TABLE IF NOT EXISTS public.photos_picker_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    connected_account_id UUID NOT NULL REFERENCES public.connected_accounts(id) ON DELETE CASCADE,
    google_session_id TEXT NOT NULL UNIQUE,
    picker_uri TEXT NOT NULL,
    media_items_set BOOLEAN NOT NULL DEFAULT FALSE,
    expire_time TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. AUDIT_LOGS (Security & compliance audit trail)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    resource_type TEXT,
    resource_id TEXT,
    ip_address INET,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast Explorer, Mail, Search, and Worker queries
CREATE INDEX IF NOT EXISTS idx_connected_accounts_user ON public.connected_accounts(user_id, status);
CREATE INDEX IF NOT EXISTS idx_folders_account_parent ON public.folders(connected_account_id, parent_drive_id) WHERE NOT is_trashed;
CREATE INDEX IF NOT EXISTS idx_folders_user_trashed ON public.folders(user_id, is_trashed);
CREATE INDEX IF NOT EXISTS idx_files_user_category ON public.files(user_id, file_category, external_modified_at DESC) WHERE NOT is_trashed;
CREATE INDEX IF NOT EXISTS idx_files_account_folder ON public.files(connected_account_id, folder_id) WHERE NOT is_trashed;
CREATE INDEX IF NOT EXISTS idx_files_user_recent ON public.files(user_id, external_modified_at DESC) WHERE NOT is_trashed;
CREATE INDEX IF NOT EXISTS idx_files_search_fts ON public.files USING GIN(search_vector);
CREATE INDEX IF NOT EXISTS idx_files_name_trgm ON public.files USING GIN(name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_emails_user_date ON public.emails(user_id, internal_date DESC);
CREATE INDEX IF NOT EXISTS idx_emails_account_date ON public.emails(connected_account_id, internal_date DESC);
CREATE INDEX IF NOT EXISTS idx_emails_account_labels ON public.emails USING GIN(label_ids);
CREATE INDEX IF NOT EXISTS idx_emails_search_fts ON public.emails USING GIN(search_vector);
CREATE INDEX IF NOT EXISTS idx_attachments_user_category ON public.attachments(user_id, attachment_category, email_date DESC);
CREATE INDEX IF NOT EXISTS idx_attachments_search_fts ON public.attachments USING GIN(search_vector);
CREATE INDEX IF NOT EXISTS idx_sync_jobs_poll ON public.sync_jobs(status, next_run_at, priority) WHERE status IN ('queued', 'running');
CREATE INDEX IF NOT EXISTS idx_sync_history_account ON public.sync_history(connected_account_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_logs_key_created ON public.api_logs(api_key_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON public.oauth_states(expires_at) WHERE consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON public.audit_logs(user_id, created_at DESC);
