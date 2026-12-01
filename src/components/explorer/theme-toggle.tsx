"use client";

import * as React from "react";
import { Moon, Sun, Monitor } from "lucide-react";
import { useTheme, type ThemeMode } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();

  const cycleTheme = () => {
    const order: ThemeMode[] = ["light", "dark", "system"];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  const label =
    theme === "dark" ? "Dark" : theme === "light" ? "Light" : "System";

  return (
    <button
      type="button"
      onClick={cycleTheme}
      title={`Theme: ${label} (click to switch)`}
      aria-label={`Theme: ${label}`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-2.5 h-8 text-xs font-medium text-ink-secondary hover:bg-hover hover:text-ink transition-colors cursor-pointer",
        compact && "px-2"
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {!compact && <span>{label}</span>}
    </button>
  );
}
