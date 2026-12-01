import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText, HardDrive } from "lucide-react";
import { ThemeToggle } from "@/components/explorer/theme-toggle";

export const metadata: Metadata = {
  title: "Terms of Service · Unified Cloud Explorer",
  description:
    "Terms governing use of the Unified Cloud Explorer web workspace, connected Google accounts, and Public REST API.",
};

export default function TermsOfServicePage() {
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
            href="/privacy"
            className="text-xs font-medium text-ink-secondary hover:text-ink"
          >
            Privacy Policy
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 px-5 py-10">
        <article className="mx-auto max-w-3xl rounded-xl border border-border-subtle bg-surface p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="space-y-2 border-b border-border-subtle pb-5">
            <div className="inline-flex items-center gap-1.5 rounded-md bg-selected px-2.5 py-1 text-[11px] font-medium text-accent">
              <FileText className="h-3.5 w-3.5" />
              Workspace &amp; API Terms
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Terms of Service
            </h1>
            <p className="text-xs text-ink-muted">
              Last updated: December 1, 2026
            </p>
          </div>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              1. Acceptance of Terms
            </h2>
            <p>
              By creating an account or accessing Unified Cloud Explorer, you
              agree to comply with these Terms of Service and our{" "}
              <Link href="/privacy" className="text-accent hover:underline">
                Privacy Policy
              </Link>
              . If you use the workspace on behalf of an organization, you
              confirm that you have authority to bind that organization.
            </p>
          </section>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              2. Connected Google Accounts &amp; Credentials
            </h2>
            <p>
              You may only connect Google Drive, Google Photos, and Gmail
              accounts that you own or are explicitly authorized to manage. You
              are responsible for keeping your workspace login credentials and
              any issued <code className="font-mono text-xs">uce_live_…</code>{" "}
              REST API keys confidential.
            </p>
          </section>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              3. Acceptable Use &amp; Public REST API
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Do not embed secret API keys in public client-side code or
                attempt to bypass rate limits, authentication checks, or
                Row-Level Security controls.
              </li>
              <li>
                Respect Google API quotas, file size limits, and applicable
                laws governing stored documents, media, and electronic mail.
              </li>
              <li>
                Permanent delete operations executed via the Explorer UI or
                REST API permanently remove data from connected Google Drive
                accounts and cannot be undone once confirmed.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              4. Ownership of Content
            </h2>
            <p>
              You retain all ownership and intellectual property rights in your
              files, photos, emails, and attachments. Unified Cloud Explorer
              acts solely as a workspace client and integration interface on your
              behalf.
            </p>
          </section>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              5. Service Availability &amp; Liability
            </h2>
            <p>
              Unified Cloud Explorer relies on external upstream services
              (including Google APIs and Supabase) and is provided on an
              &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without
              warranties of uninterrupted availability. To the maximum extent
              permitted by law, we are not liable for indirect, incidental, or
              consequential damages arising from upstream outages or accidental
              user deletion.
            </p>
          </section>

          <section className="space-y-2 text-sm text-ink-secondary leading-relaxed">
            <h2 className="text-base font-semibold text-ink">
              6. Suspension &amp; Termination
            </h2>
            <p>
              You may stop using the service at any time by revoking API keys
              and disconnecting linked Google accounts. We reserve the right to
              suspend access or revoke API credentials involved in abusive
              traffic, security violations, or unauthorized access attempts.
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
            <Link href="/privacy" className="text-accent hover:underline">
              Read Privacy Policy
            </Link>
          </div>
        </article>
      </main>
    </div>
  );
}
