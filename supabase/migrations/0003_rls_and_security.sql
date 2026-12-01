-- ============================================================================
-- 0003_rls_and_security.sql
-- Strict Row-Level Security (RLS) & Credential Isolation
-- ============================================================================

-- Enable RLS on every table
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connected_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_statistics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oauth_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photos_picker_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. USERS: Users can read and update only their own profile
DROP POLICY IF EXISTS "users_select_own" ON public.users;
CREATE POLICY "users_select_own" ON public.users
    FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own" ON public.users
    FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- 2. CONNECTED_ACCOUNTS: Safe view / server-managed table.
-- Revoke direct browser read/write on encrypted token columns so secrets never leak
-- even if a client queries PostgREST directly with the anon key.
REVOKE ALL ON public.connected_accounts FROM anon, authenticated;
REVOKE ALL ON public.oauth_states FROM anon, authenticated;
REVOKE ALL ON public.api_keys FROM anon, authenticated;

-- Safe non-sensitive projection for client-side reads (only non-secret metadata)
CREATE OR REPLACE VIEW public.connected_accounts_safe
WITH (security_invoker = true) AS
SELECT
    id,
    user_id,
    google_user_id,
    email,
    display_name,
    avatar_url,
    account_label,
    granted_scopes,
    status,
    last_error_code,
    last_error_message,
    last_drive_sync_at,
    last_gmail_sync_at,
    last_quota_sync_at,
    created_at,
    updated_at
FROM public.connected_accounts;

GRANT SELECT ON public.connected_accounts_safe TO authenticated;

DROP POLICY IF EXISTS "connected_accounts_owner_select" ON public.connected_accounts;
CREATE POLICY "connected_accounts_owner_select" ON public.connected_accounts
    FOR SELECT USING (auth.uid() = user_id);

-- 3. STORAGE_STATISTICS
DROP POLICY IF EXISTS "storage_stats_owner_select" ON public.storage_statistics;
CREATE POLICY "storage_stats_owner_select" ON public.storage_statistics
    FOR SELECT USING (auth.uid() = user_id);

-- 4. FOLDERS
DROP POLICY IF EXISTS "folders_owner_all" ON public.folders;
CREATE POLICY "folders_owner_all" ON public.folders
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 5. FILES
DROP POLICY IF EXISTS "files_owner_all" ON public.files;
CREATE POLICY "files_owner_all" ON public.files
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 6. EMAILS
DROP POLICY IF EXISTS "emails_owner_all" ON public.emails;
CREATE POLICY "emails_owner_all" ON public.emails
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 7. ATTACHMENTS
DROP POLICY IF EXISTS "attachments_owner_all" ON public.attachments;
CREATE POLICY "attachments_owner_all" ON public.attachments
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 8. FAVORITES
DROP POLICY IF EXISTS "favorites_owner_all" ON public.favorites;
CREATE POLICY "favorites_owner_all" ON public.favorites
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 9. SYNC_JOBS & SYNC_HISTORY (Read-only for owning user; mutated by server worker)
DROP POLICY IF EXISTS "sync_jobs_owner_select" ON public.sync_jobs;
CREATE POLICY "sync_jobs_owner_select" ON public.sync_jobs
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "sync_history_owner_select" ON public.sync_history;
CREATE POLICY "sync_history_owner_select" ON public.sync_history
    FOR SELECT USING (auth.uid() = user_id);

-- 10. API_KEYS (Safe view for metadata; key_hash never exposed to client)
CREATE OR REPLACE VIEW public.api_keys_safe
WITH (security_invoker = true) AS
SELECT
    id,
    user_id,
    name,
    key_prefix,
    scopes,
    rate_limit_per_min,
    last_used_at,
    expires_at,
    revoked_at,
    created_at
FROM public.api_keys;

GRANT SELECT ON public.api_keys_safe TO authenticated;

DROP POLICY IF EXISTS "api_keys_owner_select" ON public.api_keys;
CREATE POLICY "api_keys_owner_select" ON public.api_keys
    FOR SELECT USING (auth.uid() = user_id);

-- 11. API_LOGS (Read-only for owning user)
DROP POLICY IF EXISTS "api_logs_owner_select" ON public.api_logs;
CREATE POLICY "api_logs_owner_select" ON public.api_logs
    FOR SELECT USING (auth.uid() = user_id);

-- 12. PHOTOS_PICKER_SESSIONS
DROP POLICY IF EXISTS "photos_sessions_owner_all" ON public.photos_picker_sessions;
CREATE POLICY "photos_sessions_owner_all" ON public.photos_picker_sessions
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 13. AUDIT_LOGS (Read-only for owning user; written by server service_role)
DROP POLICY IF EXISTS "audit_logs_owner_select" ON public.audit_logs;
CREATE POLICY "audit_logs_owner_select" ON public.audit_logs
    FOR SELECT USING (auth.uid() = user_id);

-- Restrict security-critical functions from anonymous execution
REVOKE EXECUTE ON FUNCTION public.refresh_account_item_counts(UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.try_lock_account_refresh(UUID) FROM PUBLIC, anon, authenticated;
