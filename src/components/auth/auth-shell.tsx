import Link from "next/link";
import { HardDrive, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/explorer/theme-toggle";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Subtle Windows 11 window bar */}
      <header className="h-12 px-4 sm:px-6 border-b border-border-subtle bg-surface/80 backdrop-blur-md flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded-md bg-accent/12 text-accent flex items-center justify-center border border-accent/20">
            <HardDrive className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight">
            Unified Cloud Explorer
          </span>
        </Link>
        <ThemeToggle />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[420px] rounded-xl border border-border-subtle bg-surface shadow-sm overflow-hidden">
          <div className="p-6 sm:p-7 space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-accent bg-selected px-2 py-0.5 rounded-md">
                <ShieldCheck className="h-3.5 w-3.5" />
                Encrypted Cloud Workspace
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-ink">
                {title}
              </h1>
              <p className="text-sm text-ink-secondary">{subtitle}</p>
            </div>

            {children}
          </div>

          {footer ? (
            <div className="px-6 py-4 bg-surface-alt border-t border-border-subtle text-xs text-ink-secondary">
              {footer}
            </div>
          ) : null}
        </div>
      </main>

      <footer className="py-3 px-6 border-t border-border-subtle text-[11px] text-ink-muted flex items-center justify-center gap-4">
        <Link href="/privacy" className="hover:text-ink transition-colors">
          Privacy Policy
        </Link>
        <span>·</span>
        <Link href="/terms" className="hover:text-ink transition-colors">
          Terms of Service
        </Link>
      </footer>
    </div>
  );
}
