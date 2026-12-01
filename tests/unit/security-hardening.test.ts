import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { APP_SECURITY_HEADERS } from "@/lib/security/headers";
import { getBreadcrumbsForPath } from "@/lib/explorer/navigation";
import { GET as healthGet } from "@/app/api/health/route";
import { proxy } from "@/proxy";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

describe("Security hardening & health checks", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("includes required defense-in-depth HTTP security headers", () => {
    const headerMap = new Map(
      APP_SECURITY_HEADERS.map((entry) => [entry.key.toLowerCase(), entry.value])
    );

    expect(headerMap.get("x-content-type-options")).toBe("nosniff");
    expect(headerMap.get("x-frame-options")).toBe("DENY");
    expect(headerMap.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin"
    );
    expect(headerMap.get("strict-transport-security")).toContain("max-age=");
    expect(headerMap.get("content-security-policy")).toContain(
      "frame-ancestors 'none'"
    );
    expect(headerMap.get("content-security-policy")).toContain(
      "object-src 'none'"
    );
  });

  it("reports 503 degraded when required environment secrets are absent and 200 when configured", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.WORKER_CRON_SECRET;

    const degradedRes = await healthGet();
    expect(degradedRes.status).toBe(503);
    expect(degradedRes.headers.get("cache-control")).toBe("no-store");
    const degradedJson = await degradedRes.json();
    expect(degradedJson.status).toBe("degraded");

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-placeholder-value";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-placeholder-value";
    process.env.GOOGLE_CLIENT_ID = "google-client-id-value";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret-value";
    process.env.GOOGLE_REDIRECT_URI = "http://localhost:3000/api/google/callback";
    process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
    process.env.API_KEY_HMAC_SECRET = "b".repeat(64);
    process.env.OAUTH_STATE_SECRET = "c".repeat(64);
    process.env.WORKER_CRON_SECRET = "worker-cron-secret-value";

    const okRes = await healthGet();
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.status).toBe("ok");
    expect(okJson.checks.supabaseConfigured).toBe(true);
    expect(okJson.checks.googleOAuthConfigured).toBe(true);
    expect(okJson.checks.cryptoConfigured).toBe(true);
  });

  it("protects /search in Next.js proxy and provides Search breadcrumbs", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const res = await proxy(new NextRequest("http://localhost:3000/search?q=test"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login");

    expect(getBreadcrumbsForPath("/search")).toEqual([
      { label: "Cloud Explorer", href: "/home" },
      { label: "Search", href: "/search" },
    ]);

    const privacyRes = await proxy(new NextRequest("http://localhost:3000/privacy"));
    expect(privacyRes.status).toBe(200);
    const termsRes = await proxy(new NextRequest("http://localhost:3000/terms"));
    expect(termsRes.status).toBe(200);

    const connectRes = await proxy(
      new NextRequest("http://localhost:3000/connect-website")
    );
    expect(connectRes.status).toBe(307);
    expect(getBreadcrumbsForPath("/connect-website")).toEqual([
      { label: "Cloud Explorer", href: "/home" },
      { label: "Connect Website", href: "/connect-website" },
    ]);
  });
});
