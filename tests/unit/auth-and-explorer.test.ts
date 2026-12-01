import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  ForgotPasswordSchema,
  LoginSchema,
  ProfileUpdateSchema,
  ResetPasswordSchema,
  SignUpSchema,
  sanitizeNextPath,
} from "@/lib/auth/validation";
import {
  SIDEBAR_NAV_ITEMS,
  getBreadcrumbsForPath,
} from "@/lib/explorer/navigation";
import {
  filterExplorerItems,
  formatBytes,
  sortExplorerItems,
  type ExplorerItem,
} from "@/lib/explorer/format";
import { proxy } from "@/proxy";

describe("Authentication Validation & Redirect Safety", () => {
  it("validates signup, login, forgot/reset password, and profile schemas", () => {
    expect(
      SignUpSchema.safeParse({
        fullName: "Jane Doe",
        email: "jane@example.com",
        password: "Password1",
        confirmPassword: "Password1",
      }).success
    ).toBe(true);

    expect(
      SignUpSchema.safeParse({
        fullName: "Jane Doe",
        email: "jane@example.com",
        password: "Password1",
        confirmPassword: "Password2",
      }).success
    ).toBe(false);

    expect(
      LoginSchema.safeParse({ email: "jane@example.com", password: "secret" })
        .success
    ).toBe(true);
    expect(ForgotPasswordSchema.safeParse({ email: "bad-email" }).success).toBe(
      false
    );
    expect(
      ResetPasswordSchema.safeParse({
        password: "short",
        confirmPassword: "short",
      }).success
    ).toBe(false);
    expect(
      ProfileUpdateSchema.safeParse({
        fullName: "Jane Doe",
        themePreference: "dark",
        defaultViewMode: "list",
      }).success
    ).toBe(true);
  });

  it("prevents open-redirect URLs in sanitizeNextPath", () => {
    expect(sanitizeNextPath("/this-pc")).toBe("/this-pc");
    expect(sanitizeNextPath("/my-files?q=invoice")).toBe("/my-files?q=invoice");
    expect(sanitizeNextPath("https://evil.example.com")).toBe("/home");
    expect(sanitizeNextPath("//evil.example.com")).toBe("/home");
    expect(sanitizeNextPath(null)).toBe("/home");
  });
});

describe("Protected Route Proxy Guard", () => {
  it("redirects unauthenticated requests on all protected Explorer routes to /login", async () => {
    const protectedRoutes = [
      "/home",
      "/this-pc",
      "/my-files",
      "/pictures",
      "/videos",
      "/documents",
      "/audio",
      "/emails",
      "/attachments",
      "/favorites",
      "/trash",
      "/accounts",
      "/api-management",
      "/settings",
    ];

    for (const route of protectedRoutes) {
      const req = new NextRequest(`http://localhost:3000${route}`);
      const res = await proxy(req);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain("/login");
    }
  });

  it("allows public auth and health routes without redirecting", async () => {
    for (const route of ["/login", "/register", "/forgot-password", "/api/health"]) {
      const req = new NextRequest(`http://localhost:3000${route}`);
      const res = await proxy(req);
      expect(res.status).toBe(200);
    }
  });
});

describe("Explorer Navigation, Formatting, Sorting & Filtering", () => {
  it("includes all 14 required sidebar sections and builds breadcrumbs", () => {
    expect(SIDEBAR_NAV_ITEMS).toHaveLength(14);
    expect(SIDEBAR_NAV_ITEMS.map((i) => i.label)).toEqual([
      "Home",
      "This PC",
      "My Files",
      "Pictures",
      "Videos",
      "Documents",
      "Audio",
      "Emails",
      "Attachments",
      "Favorites",
      "Trash",
      "Connected Accounts",
      "API Management",
      "Settings",
    ]);

    expect(getBreadcrumbsForPath("/this-pc")).toEqual([
      { label: "Cloud Explorer", href: "/home" },
      { label: "This PC", href: "/this-pc" },
    ]);
  });

  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1024 * 1024 * 5)).toBe("5.0 MB");
    expect(formatBytes(null)).toBe("—");
  });

  it("keeps folders ahead of files when sorting and filters accurately", () => {
    const sample: ExplorerItem[] = [
      {
        id: "f1",
        kind: "file",
        name: "Alpha.pdf",
        mimeType: "application/pdf",
        category: "document",
        sizeBytes: 2048,
        modifiedAt: "2026-11-01T10:00:00Z",
        accountId: "acc-1",
        accountEmail: "a@gmail.com",
        sourceProvider: "google_drive",
      },
      {
        id: "d1",
        kind: "folder",
        name: "Zeta Folder",
        mimeType: "application/vnd.google-apps.folder",
        category: "folder",
        sizeBytes: 0,
        modifiedAt: "2026-10-01T10:00:00Z",
        accountId: "acc-2",
        accountEmail: "b@gmail.com",
        sourceProvider: "google_drive",
      },
    ];

    const sorted = sortExplorerItems(sample, "name", "asc");
    expect(sorted.map((i) => i.id)).toEqual(["d1", "f1"]);

    const filtered = filterExplorerItems(sample, {
      query: "alpha",
      accountIdFilter: "acc-1",
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.id).toBe("f1");
  });
});
