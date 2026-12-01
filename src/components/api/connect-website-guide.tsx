"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Code2,
  Copy,
  Globe,
  KeyRound,
  Link2,
  Play,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/card";

type StackKey = "nextjs" | "node" | "python" | "php" | "curl";
type UseCaseKey = "files" | "upload" | "search" | "emails";

interface ConnectWebsiteGuideProps {
  baseUrl: string;
  activeAccountsCount: number;
  hasSyncedData: boolean;
  activeApiKeysCount: number;
}

const STACK_LABELS: Record<StackKey, string> = {
  nextjs: "Next.js / React",
  node: "Node.js / Express",
  python: "Python",
  php: "PHP / WordPress",
  curl: "cURL",
};

const USE_CASE_META: Record<
  UseCaseKey,
  { label: string; scope: string; summary: string }
> = {
  files: {
    label: "Show Drive Files on Your Website",
    scope: "read:files",
    summary: "Fetch synced Drive files, folders, pictures, videos, or documents.",
  },
  upload: {
    label: "Upload Website Files to Google Drive",
    scope: "write:files",
    summary:
      "Send user uploads from your site into the Drive account with the most free space.",
  },
  search: {
    label: "Search Across Drive & Gmail",
    scope: "read:search",
    summary: "Search filenames, emails, attachments, and connected accounts.",
  },
  emails: {
    label: "Display Gmail Messages & Attachments",
    scope: "read:emails",
    summary: "Fetch indexed emails and sanitized HTML bodies into your app.",
  },
};

const SCOPE_GUIDE = [
  {
    goal: "Show connected Google accounts in a dropdown",
    scope: "read:accounts",
  },
  {
    goal: "Display total & per-account storage capacity",
    scope: "read:storage",
  },
  {
    goal: "List or download Drive files, photos, videos, docs",
    scope: "read:files",
  },
  {
    goal: "Let your website upload files into your Google Drive",
    scope: "write:files",
  },
  {
    goal: "Read Gmail inbox messages inside your platform",
    scope: "read:emails",
  },
  {
    goal: "List email attachments on your website",
    scope: "read:attachments",
  },
  {
    goal: "Run cross-platform search across Drive + Gmail",
    scope: "read:search",
  },
];

function buildSnippet(
  stack: StackKey,
  useCase: UseCaseKey,
  baseUrl: string
): string {
  const cleanBase = baseUrl.replace(/\/$/, "");

  if (stack === "curl") {
    if (useCase === "upload") {
      return `curl -X POST "${cleanBase}/api/v1/files/upload" \\
  -H "Authorization: Bearer YOUR_UCE_API_KEY" \\
  -F "mode=auto" \\
  -F "file=@./document.pdf"`;
    }
    const path =
      useCase === "files"
        ? "/api/v1/files?limit=20"
        : useCase === "search"
          ? "/api/v1/search?q=invoice"
          : "/api/v1/emails?limit=20";
    return `curl -H "Authorization: Bearer YOUR_UCE_API_KEY" \\
  "${cleanBase}${path}"`;
  }

  if (stack === "python") {
    if (useCase === "upload") {
      return `import os, requests

with open("document.pdf", "rb") as f:
    res = requests.post(
        f"{os.environ['UCE_BASE_URL']}/api/v1/files/upload",
        headers={"Authorization": f"Bearer {os.environ['UCE_API_KEY']}"},
        data={"mode": "auto"},
        files={"file": ("document.pdf", f, "application/pdf")},
        timeout=30,
    )
res.raise_for_status()
print(res.json())`;
    }
    const path =
      useCase === "files"
        ? "/api/v1/files?limit=20"
        : useCase === "search"
          ? "/api/v1/search?q=invoice"
          : "/api/v1/emails?limit=20";
    return `import os, requests

res = requests.get(
    f"{os.environ['UCE_BASE_URL']}${path}",
    headers={"Authorization": f"Bearer {os.environ['UCE_API_KEY']}"},
    timeout=15,
)
res.raise_for_status()
data = res.json()`;
  }

  if (stack === "php") {
    const path =
      useCase === "upload"
        ? "/api/v1/files/upload"
        : useCase === "files"
          ? "/api/v1/files?limit=20"
          : useCase === "search"
            ? "/api/v1/search?q=invoice"
            : "/api/v1/emails?limit=20";
    return `<?php
// Server-side PHP / WordPress snippet
$ch = curl_init("${cleanBase}${path}");
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        "Authorization: Bearer " . getenv("UCE_API_KEY"),
    ],
]);
$response = curl_exec($ch);
curl_close($ch);
$data = json_decode($response, true);`;
  }

  if (stack === "node") {
    if (useCase === "upload") {
      return `// Node.js / Express backend route (keep UCE_API_KEY in .env)
import fs from "node:fs";

const form = new FormData();
form.append("mode", "auto");
form.append("file", new Blob([fs.readFileSync("./report.pdf")]), "report.pdf");

const res = await fetch("${cleanBase}/api/v1/files/upload", {
  method: "POST",
  headers: { Authorization: \`Bearer \${process.env.UCE_API_KEY}\` },
  body: form,
});
const uploaded = await res.json();`;
    }
    const path =
      useCase === "files"
        ? "/api/v1/files?limit=20"
        : useCase === "search"
          ? "/api/v1/search?q=invoice"
          : "/api/v1/emails?limit=20";
    return `// Node.js / Express backend route (keep UCE_API_KEY in .env)
app.get("/api/cloud-data", async (_req, res) => {
  const upstream = await fetch("${cleanBase}${path}", {
    headers: { Authorization: \`Bearer \${process.env.UCE_API_KEY}\` },
  });
  const data = await upstream.json();
  res.status(upstream.status).json(data);
});`;
  }

  // Next.js / React
  if (useCase === "upload") {
    return `// 1) In YOUR website's app/api/cloud/upload/route.ts (Server Route)
export async function POST(request: Request) {
  const incomingForm = await request.formData();
  const res = await fetch("${cleanBase}/api/v1/files/upload", {
    method: "POST",
    headers: { Authorization: \`Bearer \${process.env.UCE_API_KEY}\` },
    body: incomingForm,
  });
  return Response.json(await res.json(), { status: res.status });
}`;
  }

  const path =
    useCase === "files"
      ? "/api/v1/files?limit=20"
      : useCase === "search"
        ? "/api/v1/search?q=invoice"
        : "/api/v1/emails?limit=20";
  return `// 1) In YOUR website's app/api/cloud/route.ts (Server Proxy - keeps key secret)
export async function GET() {
  const res = await fetch("${cleanBase}${path}", {
    headers: { Authorization: \`Bearer \${process.env.UCE_API_KEY}\` },
    cache: "no-store",
  });
  return Response.json(await res.json(), { status: res.status });
}

// 2) In your React page, fetch("/api/cloud") from your own backend route`;
}

export function ConnectWebsiteGuide({
  baseUrl,
  activeAccountsCount,
  hasSyncedData,
  activeApiKeysCount,
}: ConnectWebsiteGuideProps) {
  const [stack, setStack] = useState<StackKey>("nextjs");
  const [useCase, setUseCase] = useState<UseCaseKey>("files");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [testApiKey, setTestApiKey] = useState("");
  const [testEndpoint, setTestEndpoint] = useState("/api/v1/accounts");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    status: number;
    rateLimit: string | null;
    body: string;
  } | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const codeSnippet = buildSnippet(stack, useCase, baseUrl);
  const cleanBase = baseUrl.replace(/\/$/, "");

  async function copyText(id: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  async function handleLiveTest(e: React.FormEvent) {
    e.preventDefault();
    const key = testApiKey.trim();
    if (!key) {
      setTestError("Paste your uce_live_... API key first to test the connection.");
      return;
    }

    setTesting(true);
    setTestError(null);
    setTestResult(null);

    try {
      const res = await fetch(testEndpoint, {
        headers: { Authorization: `Bearer ${key}` },
        cache: "no-store",
      });
      const text = await res.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave plain text
      }
      setTestResult({
        status: res.status,
        rateLimit: res.headers.get("x-ratelimit-remaining"),
        body: formatted,
      });
    } catch (err) {
      setTestError(err instanceof Error ? err.message : "Test request failed.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            Connect to Your Website
          </h1>
          <p className="text-xs text-ink-secondary">
            Follow these steps after connecting your Google account to read
            files, upload files, or show emails on your own website or app.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-surface hover:bg-hover text-xs font-medium text-ink"
          >
            <Link2 className="h-3.5 w-3.5 text-accent" />
            Connected Accounts
          </Link>
          <Link
            href="/api-management"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-accent text-accent-fg text-xs font-medium hover:opacity-95"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Create API Key
          </Link>
        </div>
      </div>

      {/* Live 4-Step Checklist */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Step 1
              </span>
              {activeAccountsCount > 0 ? (
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3 mr-1 inline" />
                  {activeAccountsCount} connected
                </Badge>
              ) : (
                <Badge variant="warning">Pending</Badge>
              )}
            </div>
            <h2 className="text-sm font-semibold text-ink">
              Connect Google Account
            </h2>
            <p className="text-xs text-ink-secondary">
              Link Google Drive, Photos, or Gmail once under Connected Accounts.
            </p>
          </div>
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
          >
            {activeAccountsCount > 0 ? "Manage accounts" : "Connect an account"}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>

        <Card className="p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Step 2
              </span>
              {hasSyncedData ? (
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3 mr-1 inline" />
                  Synced
                </Badge>
              ) : (
                <Badge variant="neutral">
                  <Circle className="h-3 w-3 mr-1 inline" />
                  Run sync
                </Badge>
              )}
            </div>
            <h2 className="text-sm font-semibold text-ink">
              Sync Drive &amp; Gmail Data
            </h2>
            <p className="text-xs text-ink-secondary">
              Click Sync on your account card so your website sees up-to-date
              files and emails immediately.
            </p>
          </div>
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
          >
            <RefreshCw className="h-3 w-3" />
            Go to Sync controls
          </Link>
        </Card>

        <Card className="p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Step 3
              </span>
              {activeApiKeysCount > 0 ? (
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3 mr-1 inline" />
                  {activeApiKeysCount} active
                </Badge>
              ) : (
                <Badge variant="warning">Create key</Badge>
              )}
            </div>
            <h2 className="text-sm font-semibold text-ink">
              Generate an API Key
            </h2>
            <p className="text-xs text-ink-secondary">
              Create a <code className="font-mono text-[11px]">uce_live_…</code>{" "}
              key with the scopes your website needs and copy it once.
            </p>
          </div>
          <Link
            href="/api-management"
            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
          >
            Open API Management
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Card>

        <Card className="p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Step 4
              </span>
              <Badge variant="accent">Backend Env</Badge>
            </div>
            <h2 className="text-sm font-semibold text-ink">
              Add Key to Your Website
            </h2>
            <p className="text-xs text-ink-secondary">
              Put <code className="font-mono text-[11px]">UCE_BASE_URL</code> and{" "}
              <code className="font-mono text-[11px]">UCE_API_KEY</code> in your
              website&apos;s server <code className="font-mono text-[11px]">.env</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              copyText(
                "env",
                `UCE_BASE_URL=${cleanBase}\nUCE_API_KEY=uce_live_paste_your_key_here`
              )
            }
            className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline text-left cursor-pointer"
          >
            {copiedKey === "env" ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied .env template
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy .env variables
              </>
            )}
          </button>
        </Card>
      </div>

      {/* Security Rule + Scope Picker Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="p-4 space-y-3 lg:col-span-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <ShieldAlert className="h-4 w-4 text-accent" />
            Important Security Rule
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed">
            Never place your <code className="font-mono text-[11px]">uce_live_…</code>{" "}
            key directly inside frontend browser code (React components, plain
            HTML <code className="font-mono text-[11px]">&lt;script&gt;</code> tags,
            or <code className="font-mono text-[11px]">NEXT_PUBLIC_*</code>{" "}
            variables). Anyone inspecting your website could copy it.
          </p>
          <p className="text-xs text-ink-secondary leading-relaxed">
            Instead, call <code className="font-mono text-[11px]">/api/v1/*</code>{" "}
            from your own website&apos;s backend server or API route, then pass the
            JSON response to your frontend pages.
          </p>
          <div className="rounded-md border border-border-subtle bg-surface-alt p-2.5 text-[11px] font-mono text-ink space-y-1">
            <div className="text-ink-muted">Your API Base URL:</div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{cleanBase}</span>
              <button
                type="button"
                onClick={() => copyText("base", cleanBase)}
                className="shrink-0 text-accent hover:underline font-sans cursor-pointer"
              >
                {copiedKey === "base" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden lg:col-span-2">
          <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">
              Which Scopes Should You Select in Step 3?
            </h2>
            <Link
              href="/api-management"
              className="text-xs text-accent hover:underline"
            >
              Choose scopes &rarr;
            </Link>
          </div>
          <div className="divide-y divide-border-subtle text-xs">
            {SCOPE_GUIDE.map((item) => (
              <div
                key={item.scope}
                className="px-4 py-2.5 flex items-center justify-between gap-3"
              >
                <span className="text-ink-secondary">{item.goal}</span>
                <code className="shrink-0 px-2 py-0.5 rounded bg-surface-alt border border-border-subtle font-mono text-[11px] text-ink">
                  {item.scope}
                </code>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Interactive Code Builder */}
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-border-subtle flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-ink">
              Step 5: Copy Integration Code for Your Website
            </h2>
          </div>

          <button
            type="button"
            onClick={() => copyText("snippet", codeSnippet)}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-border bg-surface hover:bg-hover text-[11px] font-medium text-ink self-start sm:self-auto cursor-pointer"
          >
            {copiedKey === "snippet" ? (
              <>
                <Check className="h-3 w-3 text-accent" />
                Copied code
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy code
              </>
            )}
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-ink-secondary">
              1. Pick what your website needs to do:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {(Object.keys(USE_CASE_META) as UseCaseKey[]).map((key) => {
                const meta = USE_CASE_META[key];
                const active = useCase === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setUseCase(key)}
                    className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                      active
                        ? "border-accent bg-accent/8 text-ink"
                        : "border-border-subtle bg-surface-alt/50 text-ink-secondary hover:bg-hover"
                    }`}
                  >
                    <div className="text-xs font-medium text-ink">
                      {meta.label}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      Scope: <code className="font-mono">{meta.scope}</code>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-medium text-ink-secondary">
              2. Pick your website&apos;s backend language / framework:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(STACK_LABELS) as StackKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStack(key)}
                  className={`h-7 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    stack === key
                      ? "bg-accent text-accent-fg"
                      : "border border-border bg-surface text-ink-secondary hover:bg-hover"
                  }`}
                >
                  {STACK_LABELS[key]}
                </button>
              ))}
            </div>
          </div>

          <pre className="p-3.5 rounded-md border border-border-subtle bg-surface-alt font-mono text-xs text-ink overflow-x-auto leading-relaxed">
            {codeSnippet}
          </pre>
        </div>
      </Card>

      {/* Built-in Connection Tester */}
      <Card className="p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Test Your Connection Live
            </h2>
            <p className="text-xs text-ink-secondary">
              Paste your <code className="font-mono text-[11px]">uce_live_…</code>{" "}
              key below (kept only in memory on this page) to confirm your live{" "}
              <code className="font-mono text-[11px]">/api/v1/*</code> response
              before putting it on your website.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleLiveTest}
          className="grid grid-cols-1 md:grid-cols-3 gap-2.5"
        >
          <input
            type="password"
            value={testApiKey}
            onChange={(e) => setTestApiKey(e.target.value)}
            placeholder="Paste uce_live_... API key"
            autoComplete="off"
            className="h-9 px-3 rounded-md border border-border bg-surface text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
          <select
            value={testEndpoint}
            onChange={(e) => setTestEndpoint(e.target.value)}
            className="h-9 px-3 rounded-md border border-border bg-surface text-xs text-ink"
          >
            <option value="/api/v1/accounts">GET /api/v1/accounts</option>
            <option value="/api/v1/storage">GET /api/v1/storage</option>
            <option value="/api/v1/files?limit=5">GET /api/v1/files?limit=5</option>
            <option value="/api/v1/recent">GET /api/v1/recent</option>
            <option value="/api/v1/emails?limit=5">GET /api/v1/emails?limit=5</option>
          </select>
          <button
            type="submit"
            disabled={testing}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-md bg-accent text-accent-fg text-xs font-medium hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {testing ? "Testing…" : "Run Live Test"}
          </button>
        </form>

        {testError && (
          <div className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            {testError}
          </div>
        )}

        {testResult && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs">
              <Badge
                variant={
                  testResult.status >= 200 && testResult.status < 300
                    ? "success"
                    : "danger"
                }
              >
                HTTP {testResult.status}
              </Badge>
              {testResult.rateLimit !== null && (
                <span className="text-ink-muted">
                  Rate limit remaining: {testResult.rateLimit}
                </span>
              )}
            </div>
            <pre className="p-3 rounded-md border border-border-subtle bg-surface-alt font-mono text-[11px] text-ink max-h-64 overflow-auto">
              {testResult.body}
            </pre>
          </div>
        )}
      </Card>
    </div>
  );
}
