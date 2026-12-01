-- ============================================================================
-- 0002_auth_triggers_and_functions.sql
-- Automatic profile provisioning, updated_at maintenance, and atomic DB helpers
-- ============================================================================

-- Generic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_connected_accounts_updated_at ON public.connected_accounts;
CREATE TRIGGER trg_connected_accounts_updated_at
    BEFORE UPDATE ON public.connected_accounts
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_sync_jobs_updated_at ON public.sync_jobs;
CREATE TRIGGER trg_sync_jobs_updated_at
    BEFORE UPDATE ON public.sync_jobs
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create public.users profile when a user registers via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.users (id, email, full_name, avatar_url)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'),
        NEW.raw_user_meta_data ->> 'avatar_url'
    )
    ON CONFLICT (id) DO UPDATE
    SET
        email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, public.users.full_name),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url),
        updated_at = NOW();

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Recalculate real file and folder counts for a connected account
CREATE OR REPLACE FUNCTION public.refresh_account_item_counts(p_account_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_files INTEGER;
    v_folders INTEGER;
BEGIN
    SELECT COUNT(*)::INTEGER INTO v_files
    FROM public.files
    WHERE connected_account_id = p_account_id AND NOT is_trashed;

    SELECT COUNT(*)::INTEGER INTO v_folders
    FROM public.folders
    WHERE connected_account_id = p_account_id AND NOT is_trashed AND NOT is_root;

    UPDATE public.storage_statistics
    SET
        file_count = v_files,
        folder_count = v_folders
    WHERE connected_account_id = p_account_id;
END;
$$;

-- Acquire per-account transaction advisory lock for safe OAuth token refresh
CREATE OR REPLACE FUNCTION public.try_lock_account_refresh(p_account_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT pg_try_advisory_xact_lock(hashtext('token_refresh:' || p_account_id::TEXT));
$$;
