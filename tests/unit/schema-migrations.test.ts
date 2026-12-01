import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");

describe("Supabase SQL Migrations Integrity", () => {
  const m1 = fs.readFileSync(
    path.join(MIGRATIONS_DIR, "0001_initial_schema.sql"),
    "utf8"
  );
  const m2 = fs.readFileSync(
    path.join(MIGRATIONS_DIR, "0002_auth_triggers_and_functions.sql"),
    "utf8"
  );
  const m3 = fs.readFileSync(
    path.join(MIGRATIONS_DIR, "0003_rls_and_security.sql"),
    "utf8"
  );
  const m4 = fs.readFileSync(
    path.join(MIGRATIONS_DIR, "0004_schema_grants.sql"),
    "utf8"
  );
  const m5 = fs.readFileSync(
    path.join(MIGRATIONS_DIR, "0005_safe_views_column_grants.sql"),
    "utf8"
  );

  const requiredTables = [
    "users",
    "connected_accounts",
    "files",
    "folders",
    "emails",
    "attachments",
    "storage_statistics",
    "api_keys",
    "api_logs",
    "sync_jobs",
    "sync_history",
    "favorites",
    "oauth_states",
    "photos_picker_sessions",
    "audit_logs",
  ];

  it("defines all required normalized tables in 0001_initial_schema.sql", () => {
    for (const table of requiredTables) {
      expect(m1).toMatch(
        new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`)
      );
    }
  });

  it("enables Row-Level Security on every table in 0003_rls_and_security.sql", () => {
    for (const table of requiredTables) {
      expect(m3).toMatch(
        new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`)
      );
    }
  });

  it("locks down sensitive credential tables and exposes safe views", () => {
    expect(m3).toContain("REVOKE ALL ON public.connected_accounts FROM anon, authenticated;");
    expect(m3).toContain("REVOKE ALL ON public.oauth_states FROM anon, authenticated;");
    expect(m3).toContain("REVOKE ALL ON public.api_keys FROM anon, authenticated;");
    expect(m3).toContain("CREATE OR REPLACE VIEW public.connected_accounts_safe");
    expect(m3).toContain("CREATE OR REPLACE VIEW public.api_keys_safe");
  });

  it("provisions auth trigger and explicit search_path on functions", () => {
    expect(m2).toContain("CREATE TRIGGER on_auth_user_created");
    expect(m2).toContain("SET search_path = public");
  });

  it("grants explicit schema/table access to service_role and authenticated without exposing credential tables", () => {
    expect(m4).toContain("GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;");
    expect(m4).toContain("GRANT SELECT, UPDATE ON public.users TO authenticated;");
    expect(m4).toContain("REVOKE ALL ON public.connected_accounts FROM anon, authenticated;");
    expect(m4).toContain("REVOKE ALL ON public.oauth_states FROM anon, authenticated;");
    expect(m4).toContain("REVOKE ALL ON public.api_keys FROM anon, authenticated;");
  });

  it("grants column-level SELECT only on non-secret columns for security_invoker views", () => {
    expect(m5).toContain("ON public.connected_accounts TO authenticated;");
    expect(m5).toContain("ON public.api_keys TO authenticated;");
    expect(m5).not.toContain("encrypted_refresh_token");
    expect(m5).not.toContain("encrypted_access_token");
    expect(m5).not.toContain("key_hash");
  });
});
