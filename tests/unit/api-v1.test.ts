import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  API_KEY_SCOPES,
  extractBearerApiKey,
  hasRequiredApiScope,
  isApiKeyActive,
} from "@/lib/api/v1-auth";
import { parsePaginationParams } from "@/lib/api/v1-queries";

describe("API v1 authentication helpers", () => {
  it("extracts Bearer token or x-api-key header", () => {
    const reqBearer = new Request("http://localhost/api/v1/accounts", {
      headers: { Authorization: "Bearer uce_live_abc123" },
    });
    expect(extractBearerApiKey(reqBearer)).toBe("uce_live_abc123");

    const reqLowerBearer = new Request("http://localhost/api/v1/accounts", {
      headers: { authorization: "bearer   uce_live_xyz789  " },
    });
    expect(extractBearerApiKey(reqLowerBearer)).toBe("uce_live_xyz789");

    const reqHeader = new Request("http://localhost/api/v1/accounts", {
      headers: { "x-api-key": "uce_live_header" },
    });
    expect(extractBearerApiKey(reqHeader)).toBe("uce_live_header");

    const reqNone = new Request("http://localhost/api/v1/accounts");
    expect(extractBearerApiKey(reqNone)).toBeNull();
  });

  it("checks granted scopes and wildcard", () => {
    expect(API_KEY_SCOPES).toEqual([
      "read:accounts",
      "read:storage",
      "read:files",
      "write:files",
      "read:emails",
      "read:attachments",
      "read:search",
    ]);
    expect(hasRequiredApiScope(["read:files", "read:emails"], "read:files")).toBe(true);
    expect(hasRequiredApiScope(["read:files"], "write:files")).toBe(false);
    expect(hasRequiredApiScope(["*"], "read:search")).toBe(true);
  });

  it("validates revocation and expiration status", () => {
    const now = Date.UTC(2026, 5, 1, 12, 0, 0);
    expect(
      isApiKeyActive({ revoked_at: null, expires_at: null }, now)
    ).toBe(true);
    expect(
      isApiKeyActive(
        { revoked_at: null, expires_at: "2026-06-02T12:00:00Z" },
        now
      )
    ).toBe(true);
    expect(
      isApiKeyActive(
        { revoked_at: "2026-05-30T10:00:00Z", expires_at: null },
        now
      )
    ).toBe(false);
    expect(
      isApiKeyActive(
        { revoked_at: null, expires_at: "2026-06-01T11:59:59Z" },
        now
      )
    ).toBe(false);
    expect(
      isApiKeyActive({ revoked_at: null, expires_at: "not-a-date" }, now)
    ).toBe(false);
  });
});

describe("API v1 pagination helper", () => {
  it("parses and clamps limit and offset", () => {
    expect(
      parsePaginationParams(new NextRequest("http://localhost/api/v1/files"))
    ).toEqual({ limit: 50, offset: 0 });

    expect(
      parsePaginationParams(
        new NextRequest("http://localhost/api/v1/files?limit=999&offset=-10")
      )
    ).toEqual({ limit: 200, offset: 0 });

    expect(
      parsePaginationParams(
        new NextRequest("http://localhost/api/v1/files?limit=0&offset=25")
      )
    ).toEqual({ limit: 1, offset: 25 });

    expect(
      parsePaginationParams(
        new NextRequest("http://localhost/api/v1/files?limit=abc&offset=xyz")
      )
    ).toEqual({ limit: 50, offset: 0 });
  });
});
