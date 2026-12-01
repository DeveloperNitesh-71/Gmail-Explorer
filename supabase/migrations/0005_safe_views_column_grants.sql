-- ============================================================================
-- 0005_safe_views_column_grants.sql
-- Grant column-level SELECT on non-secret columns only so security_invoker
-- views (connected_accounts_safe, api_keys_safe) work with full RLS while
-- encrypted tokens and key hashes remain strictly inaccessible to clients.
-- ============================================================================

GRANT SELECT (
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
) ON public.connected_accounts TO authenticated;

GRANT SELECT (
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
) ON public.api_keys TO authenticated;

GRANT SELECT ON public.connected_accounts_safe TO authenticated;
GRANT SELECT ON public.api_keys_safe TO authenticated;
