"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabasePublicConfigured } from "@/lib/auth/session";
import {
  ForgotPasswordSchema,
  LoginSchema,
  ProfileUpdateSchema,
  ResetPasswordSchema,
  SignUpSchema,
  sanitizeNextPath,
} from "@/lib/auth/validation";
import { recordAuditLog } from "@/lib/security/audit";

export interface AuthActionState {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string[]>;
}

async function resolveOriginUrl(): Promise<string> {
  const h = await headers();
  const host =
    h.get("x-forwarded-host")?.split(",")[0]?.trim() ?? h.get("host")?.trim();
  if (host && /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(host)) {
    const rawProto = h
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      ?.toLowerCase();
    const isLocalHost =
      host.startsWith("localhost") || host.startsWith("127.0.0.1");
    const proto =
      rawProto === "http" || rawProto === "https"
        ? rawProto
        : isLocalHost
          ? "http"
          : "https";
    return `${proto}://${host}`;
  }
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}

async function safeAudit(
  userId: string | null,
  eventType: string,
  metadata: Record<string, unknown> = {}
) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    await recordAuditLog({
      userId,
      eventType,
      resourceType: "auth",
      metadata,
    });
  } catch {
    // Audit failure should never break primary auth response
  }
}

export async function loginAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!isSupabasePublicConfigured()) {
    return {
      status: "error",
      message:
        "Supabase credentials are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
    };
  }

  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") || undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please check your email and password.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    return {
      status: "error",
      message: error.message,
    };
  }

  await safeAudit(data.user?.id ?? null, "user.login", {
    email: parsed.data.email,
  });

  const destination = sanitizeNextPath(parsed.data.next, "/home");
  redirect(destination);
}

export async function signUpAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!isSupabasePublicConfigured()) {
    return {
      status: "error",
      message:
        "Supabase credentials are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
    };
  }

  const parsed = SignUpSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const origin = await resolveOriginUrl();
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
      },
      emailRedirectTo: `${origin}/api/auth/callback?next=/home`,
    },
  });

  if (error) {
    return {
      status: "error",
      message: error.message,
    };
  }

  await safeAudit(data.user?.id ?? null, "user.signup", {
    email: parsed.data.email,
  });

  // If email confirmation is disabled on the Supabase project, session is created immediately
  if (data.session) {
    redirect("/home");
  }

  return {
    status: "success",
    message:
      "Account created. Check your email inbox for the confirmation link before signing in.",
  };
}

export async function logoutAction(): Promise<void> {
  if (isSupabasePublicConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    await supabase.auth.signOut();
    if (user) {
      await safeAudit(user.id, "user.logout");
    }
  }
  redirect("/login");
}

export async function forgotPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!isSupabasePublicConfigured()) {
    return {
      status: "error",
      message:
        "Supabase credentials are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
    };
  }

  const parsed = ForgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please enter a valid email address.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const origin = await resolveOriginUrl();
  const supabase = await createSupabaseServerClient();

  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    {
      redirectTo: `${origin}/api/auth/callback?next=/reset-password`,
    }
  );

  if (error) {
    return {
      status: "error",
      message: error.message,
    };
  }

  return {
    status: "success",
    message:
      "If an account exists for that email, a password recovery link has been sent.",
  };
}

export async function resetPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!isSupabasePublicConfigured()) {
    return {
      status: "error",
      message: "Supabase credentials are not configured yet.",
    };
  }

  const parsed = ResetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the password fields.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      status: "error",
      message:
        "Your recovery session has expired or is invalid. Request a new password reset link.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return {
      status: "error",
      message: error.message,
    };
  }

  await safeAudit(user.id, "user.password_reset");

  return {
    status: "success",
    message: "Your password has been updated. You can now continue to your Explorer.",
  };
}

export async function updateProfileAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  if (!isSupabasePublicConfigured()) {
    return {
      status: "error",
      message: "Supabase credentials are not configured.",
    };
  }

  const parsed = ProfileUpdateSchema.safeParse({
    fullName: formData.get("fullName"),
    themePreference: formData.get("themePreference"),
    defaultViewMode: formData.get("defaultViewMode"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review your profile settings.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { error } = await supabase
    .from("users")
    .update({
      full_name: parsed.data.fullName,
      theme_preference: parsed.data.themePreference,
      default_view_mode: parsed.data.defaultViewMode,
    })
    .eq("id", user.id);

  if (error) {
    return {
      status: "error",
      message: error.message,
    };
  }

  await supabase.auth.updateUser({
    data: { full_name: parsed.data.fullName },
  });

  revalidatePath("/settings");
  revalidatePath("/home");

  return {
    status: "success",
    message: "Profile and preferences saved.",
  };
}
