-- ============================================================================
-- 0004_schema_grants.sql
-- Explicit schema/table/sequence grants for service_role & authenticated roles,
-- plus safe backfill of public.users from existing auth.users rows.
-- ============================================================================

-- 1. Schema usage
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 2. Full server-side access for service_role (used by Admin client & workers)
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT ALL PRIVILEGES ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT ALL PRIVILEGES ON SEQUENCES TO service_role;

-- 3. Authenticated user grants (strictly enforced by RLS policies in 0003)
GRANT SELECT, UPDATE ON public.users TO authenticated;
GRANT SELECT ON public.storage_statistics, public.sync_jobs, public.sync_history, public.api_logs, public.audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.folders, public.files, public.emails, public.attachments, public.favorites, public.photos_picker_sessions TO authenticated;
GRANT SELECT ON public.connected_accounts_safe, public.api_keys_safe TO authenticated;

-- Keep credential tables strictly inaccessible to anon/authenticated
REVOKE ALL ON public.connected_accounts FROM anon, authenticated;
REVOKE ALL ON public.oauth_states FROM anon, authenticated;
REVOKE ALL ON public.api_keys FROM anon, authenticated;

-- 4. Backfill any auth.users created before 0002 trigger was installed
INSERT INTO public.users (id, email, full_name, avatar_url)
SELECT
    id,
    COALESCE(email, ''),
    COALESCE(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name'),
    raw_user_meta_data ->> 'avatar_url'
FROM auth.users
ON CONFLICT (id) DO NOTHING;
