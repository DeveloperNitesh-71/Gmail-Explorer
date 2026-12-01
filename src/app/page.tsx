import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Cloud,
  FolderOpen,
  HardDrive,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { ThemeToggle } from "@/components/explorer/theme-toggle";

async function AuthGate() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/home");
  }
  return null;
}

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <Suspense fallback={null}>
        <AuthGate />
      </Suspense>

      <header className="h-13 px-5 sm:px-8 border-b border-border-subtle bg-surface/80 backdrop-blur-md flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-accent/12 text-accent flex items-center justify-center border border-accent/20">
            <HardDrive className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight">
            Unified Cloud Explorer
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <Link
            href="/login"
            className="inline-flex items-center h-8 px-3 rounded-md text-xs font-medium text-ink-secondary hover:bg-hover hover:text-ink transition-colors"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="inline-flex items-center h-8 px-3.5 rounded-md text-xs font-medium bg-accent text-accent-fg hover:bg-accent-hover transition-colors"
          >
            Get started
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-14">
        <div className="w-full max-w-4xl space-y-10">
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              Windows 11-Inspired Multi-Account Cloud OS
            </div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink leading-tight">
              One File Explorer for all your Google Drives, Gmail, and Photos.
            </h1>
            <p className="text-base text-ink-secondary leading-relaxed">
              Browse each connected Google account as an independent virtual
              drive, explore unified media and email attachments, and keep every
              credential encrypted server-side.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 h-10 px-5 rounded-md bg-accent text-accent-fg text-sm font-medium hover:bg-accent-hover transition-colors"
              >
                Create workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 h-10 px-5 rounded-md border border-border-strong bg-surface text-ink text-sm font-medium hover:bg-hover transition-colors"
              >
                Sign in to Explorer
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-border-subtle bg-surface p-5 space-y-2">
              <FolderOpen className="h-5 w-5 text-accent" />
              <h2 className="text-sm font-semibold">Virtual Cloud Drives</h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Inspect every Google account separately in This PC with its real
                folder hierarchy and quota.
              </p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-surface p-5 space-y-2">
              <Mail className="h-5 w-5 text-accent" />
              <h2 className="text-sm font-semibold">Unified Mail & Media</h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                Access Gmail messages, attachments, Drive files, and Google
                Photos Picker media from one interface.
              </p>
            </div>
            <div className="rounded-xl border border-border-subtle bg-surface p-5 space-y-2">
              <Lock className="h-5 w-5 text-accent" />
              <h2 className="text-sm font-semibold">Zero-Leak Token Vault</h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                AES-256-GCM encrypted OAuth tokens, Supabase Row-Level Security,
                and hashed REST API keys.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="py-4 px-6 border-t border-border-subtle text-xs text-ink-muted flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5">
          <Cloud className="h-3.5 w-3.5" />
          Unified Cloud Explorer
        </span>
        <div className="flex items-center gap-4">
          <Link href="/privacy" className="hover:text-ink transition-colors">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-ink transition-colors">
            Terms of Service
          </Link>
          <span className="hidden sm:inline">Encrypted Multi-Account Workspace</span>
        </div>
      </footer>
    </div>
  );
}
