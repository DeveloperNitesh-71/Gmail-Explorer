import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserProfile } from "@/types/database";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  themePreference: "light" | "dark" | "system";
  defaultViewMode: "grid" | "list";
  createdAt: string;
}

export function isSupabasePublicConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * Verifies the user's Supabase Auth session via supabase.auth.getUser()
 * and loads their profile row from public.users.
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  await connection();

  if (!isSupabasePublicConfigured()) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const { data: profile } = await supabase
    .from("users")
    .select(
      "id, email, full_name, avatar_url, theme_preference, default_view_mode, created_at"
    )
    .eq("id", user.id)
    .maybeSingle<Omit<UserProfile, "updated_at">>();

  const metaName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : null;

  return {
    id: user.id,
    email: profile?.email ?? user.email ?? "",
    fullName: profile?.full_name ?? metaName,
    avatarUrl: profile?.avatar_url ?? null,
    themePreference: profile?.theme_preference ?? "system",
    defaultViewMode: profile?.default_view_mode ?? "grid",
    createdAt: profile?.created_at ?? user.created_at,
  };
}

/**
 * Requires an authenticated session, redirecting unauthenticated callers to /login.
 */
export async function requireCurrentUser(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}
