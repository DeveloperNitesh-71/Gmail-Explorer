# Supabase Remote Database Setup

These migrations are designed for your **remote Supabase PostgreSQL project**.

## Option A: Apply via Supabase CLI (Recommended)

1. Link your local workspace to your remote Supabase project:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   ```
2. Push all migrations in `supabase/migrations/` in order:
   ```bash
   npx supabase db push
   ```

## Option B: Apply via Supabase Dashboard SQL Editor

Run each file in `supabase/migrations/` sequentially in the Supabase Dashboard **SQL Editor**:
1. `0001_initial_schema.sql`
2. `0002_auth_triggers_and_functions.sql`
3. `0003_rls_and_security.sql`
4. `0004_schema_grants.sql`
5. `0005_safe_views_column_grants.sql`

## Verification Checklist After Applying

1. Confirm all 15 tables exist in `public` with **RLS enabled**.
2. Confirm `connected_accounts_safe` and `api_keys_safe` views exist.
3. Confirm trigger `on_auth_user_created` exists on `auth.users`.
4. Confirm `anon` and `authenticated` roles cannot select `encrypted_refresh_token` or `key_hash` directly.
