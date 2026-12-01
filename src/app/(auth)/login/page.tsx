"use client";

import { Suspense, useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { loginAction, type AuthActionState } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

const initialState: AuthActionState = { status: "idle" };

function LoginForm() {
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") ?? "/home";
  const callbackError = searchParams.get("error");
  const reason = searchParams.get("reason");

  const [state, formAction, isPending] = useActionState(
    loginAction,
    initialState
  );

  const bannerMessage =
    state.status === "error"
      ? state.message
      : callbackError === "auth_callback_failed"
        ? "Email verification or recovery link expired or is invalid. Please try again."
        : callbackError === "supabase_not_configured" || reason === "config"
          ? "Supabase environment variables are not configured yet in .env.local."
          : reason === "unauthenticated"
            ? "Sign in to open your Cloud Explorer workspace."
            : null;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={nextPath} />

      {bannerMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-500/25 bg-red-500/10 px-3 py-2.5 text-xs text-red-700 dark:text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{bannerMessage}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="email">Email address</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
        />
        {state.fieldErrors?.email?.[0] ? (
          <p className="text-xs text-red-600 dark:text-red-400">
            {state.fieldErrors.email[0]}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link
            href="/forgot-password"
            className="text-xs text-accent hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          required
        />
        {state.fieldErrors?.password?.[0] ? (
          <p className="text-xs text-red-600 dark:text-red-400">
            {state.fieldErrors.password[0]}
          </p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Signing in…
          </>
        ) : (
          <>
            Sign in
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthShell
      title="Sign in to Explorer"
      subtitle="Access your unified Google Drives, Gmail accounts, and media libraries."
      footer={
        <div className="flex items-center justify-between">
          <span>New to Unified Cloud Explorer?</span>
          <Link
            href="/register"
            className="font-medium text-accent hover:underline"
          >
            Create account
          </Link>
        </div>
      }
    >
      <Suspense fallback={<div className="h-44 animate-pulse rounded-md bg-surface-alt" />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
