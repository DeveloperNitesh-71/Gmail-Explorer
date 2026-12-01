import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, HardDrive, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/explorer/theme-toggle";

export const metadata: Metadata = {
  title: "Privacy Policy · Unified Cloud Explorer",
  description:
    "How Unified Cloud Explorer handles account information, encrypted Google OAuth tokens, synced metadata, and REST API logs.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <header className="h-13 px-5 sm:px-8 border-b border-border-subtle bg-surface/80 backdrop-blur-md flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-accent/12 text-accent flex items-center justify-center border border-accent/20">
            <HardDrive className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight">
            Unified Cloud Explorer
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <Link
            href="/terms"
            className="text-xs font-medium text-ink-secondary hover:text-ink"
          >
            Terms of Service
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 px-5 py-10">
        <article className="mx-auto max-w-3xl rounded-xl border border-border-subtle bg-surface p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="space-y-2 border-b border-border-subtle pb-5">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-selected px-2.5 py-1 text-[11px] font-medium text-accent">
              <ShieldCheck className="h-3.5 w-3.5" />
              Privacy &amp; Data Protection
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Privacy Policy
            </h1>
            <p className="text-xs text-ink-muted">
              Last updated: December 1, 2026
            </p>
          </div>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              1. Information We Collect
            </h2>
            <p>
              When you create a Unified Cloud Explorer workspace, we collect
              your Supabase authentication email address, display name, and
              workspace preferences (such as theme and default layout mode).
            </p>
            <p>
              When you explicitly connect Google accounts via OAuth 2.0, we
              store your connected Google email/profile label, granted OAuth
              scopes, encrypted access and refresh tokens, and indexed metadata
              needed to render your Explorer workspace (Drive folder structure,
              file metadata, storage quota statistics, Gmail headers/snippets,
              attachment metadata, and Photos Picker selections).
            </p>
          </section>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              2. How We Use Information
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Display connected Google Drives, Gmail messages, attachments, and
                media libraries inside your authenticated workspace.
              </li>
              <li>
                Perform user-initiated actions such as uploading files, renaming,
                starring, trashing/restoring, sending emails, and searching.
              </li>
              <li>
                Enforce per-key rate limits and log security audit events
                (<code className="font-mono text-xs">audit_logs</code> and{" "}
                <code className="font-mono text-xs">api_logs</code>).
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              3. Google API Services User Data Policy (Limited Use)
            </h2>
            <p>
              Unified Cloud Explorer&apos;s use and transfer to any other app of
              information received from Google APIs adheres to the{" "}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:underline"
              >
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements.
            </p>
            <p>
              We never sell Google Workspace data, never use Google Drive,
              Gmail, or Google Photos data for advertising, and never use your
              private data to train generalized AI or machine learning models.
            </p>
          </section>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              4. Security &amp; Encryption
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Google OAuth tokens are encrypted server-side with AES-256-GCM
                before storage and are never exposed to browser clients.
              </li>
              <li>
                Developer REST API keys are hashed using HMAC-SHA256 prior to
                persistence and cannot be retrieved after creation.
              </li>
              <li>
                Database access is isolated per user through PostgreSQL
                Row-Level Security (RLS) policies and safe projection views.
              </li>
              <li>
                HTML email bodies are sanitized server-side (blocking remote
                tracking pixels by default) and rendered inside sandboxed frames.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              5. Data Control &amp; Revocation
            </h2>
            <p>
              You may disconnect any Google account at any time from{" "}
              <code className="font-mono text-xs">/accounts</code>, revoke REST
              API keys from{" "}
              <code className="font-mono text-xs">/api-management</code>, or
              revoke Unified Cloud Explorer&apos;s access directly from your
              Google Account security settings. Disconnecting an account removes
              access for future syncing and API requests.
            </p>
          </section>

          <div className="pt-4 border-t border-border-subtle flex items-center justify-between text-xs">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-ink-secondary hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Home
            </Link>
            <Link href="/terms" className="text-accent hover:underline">
              Read Terms of Service
            </Link>
          </div>
        </article>
      </main>
    </div>
  );
}
