"use client";

import { useActionState, useEffect } from "react";
import { AlertCircle, CheckCircle2, Loader2, LogOut, Save } from "lucide-react";
import {
  logoutAction,
  updateProfileAction,
  type AuthActionState,
} from "@/app/actions/auth";
import { useTheme, type ThemeMode } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";

const initialState: AuthActionState = { status: "idle" };

export function SettingsForm({
  email,
  fullName,
  themePreference,
  defaultViewMode,
}: {
  email: string;
  fullName: string | null;
  themePreference: ThemeMode;
  defaultViewMode: "grid" | "list";
}) {
  const { setTheme } = useTheme();
  const [state, formAction, isPending] = useActionState(
    updateProfileAction,
    initialState
  );

  useEffect(() => {
    setTheme(themePreference);
  }, [themePreference, setTheme]);

  return (
    <div className="max-w-2xl space-y-5">
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Profile & Explorer Preferences
          </h2>
          <p className="text-xs text-ink-secondary">
            Stored securely in your Supabase user profile.
          </p>
        </div>

        <form action={formAction} className="space-y-4">
          {state.status === "error" && state.message ? (
            <div className="flex items-start gap-2 rounded-md border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{state.message}</span>
            </div>
          ) : null}

          {state.status === "success" && state.message ? (
            <div className="flex items-start gap-2 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{state.message}</span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="email">Account email</Label>
            <Input id="email" value={email} disabled />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fullName">Display name</Label>
            <Input
              id="fullName"
              name="fullName"
              defaultValue={fullName ?? ""}
              placeholder="Your name"
              required
            />
            {state.fieldErrors?.fullName?.[0] ? (
              <p className="text-xs text-red-600 dark:text-red-400">
                {state.fieldErrors.fullName[0]}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="themePreference">Theme</Label>
              <select
                id="themePreference"
                name="themePreference"
                defaultValue={themePreference}
                onChange={(e) => setTheme(e.target.value as ThemeMode)}
                className="flex h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="defaultViewMode">Default Explorer view</Label>
              <select
                id="defaultViewMode"
                name="defaultViewMode"
                defaultValue={defaultViewMode}
                className="flex h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <option value="grid">Grid view</option>
                <option value="list">List (Details) view</option>
              </select>
            </div>
          </div>

          <Button type="submit" disabled={isPending}>
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving…
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Save preferences
              </>
            )}
          </Button>
        </form>
      </Card>

      <Card className="p-5 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-ink">Session</h2>
          <p className="text-xs text-ink-secondary">
            Sign out of Unified Cloud Explorer on this browser.
          </p>
        </div>
        <form action={logoutAction}>
          <Button type="submit" variant="outline">
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </form>
      </Card>
    </div>
  );
}
