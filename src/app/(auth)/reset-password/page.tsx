"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import {
  resetPasswordAction,
  type AuthActionState,
} from "@/app/actions/auth";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

const initialState: AuthActionState = { status: "idle" };

export default function ResetPasswordPage() {
  const [state, formAction, isPending] = useActionState(
    resetPasswordAction,
    initialState
  );

  return (
    <AuthShell
      title="Set a new password"
      subtitle="Choose a strong password for your Unified Cloud Explorer account."
      footer={
        <div className="flex items-center justify-between">
          <span>Finished updating?</span>
          <Link href="/home" className="font-medium text-accent hover:underline">
            Go to Explorer
          </Link>
        </div>
      }
    >
      <form action={formAction} className="space-y-4">
        {state.status === "error" && state.message ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-500/25 bg-red-500/10 px-3 py-2.5 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{state.message}</span>
          </div>
        ) : null}

        {state.status === "success" && state.message ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-700 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{state.message}</span>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="password">New password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 chars, letter + number"
            required
          />
          {state.fieldErrors?.password?.[0] ? (
            <p className="text-xs text-red-600 dark:text-red-400">
              {state.fieldErrors.password[0]}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword">Confirm new password</Label>
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Repeat new password"
            required
          />
          {state.fieldErrors?.confirmPassword?.[0] ? (
            <p className="text-xs text-red-600 dark:text-red-400">
              {state.fieldErrors.confirmPassword[0]}
            </p>
          ) : null}
        </div>

        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Updating password…
            </>
          ) : (
            <>
              <KeyRound className="h-4 w-4" />
              Update password
            </>
          )}
        </Button>
      </form>
    </AuthShell>
  );
}
