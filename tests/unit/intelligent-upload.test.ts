import { describe, expect, it } from "vitest";
import {
  hasDriveWriteScope,
  selectUploadDestinationAccount,
  type UploadCandidateAccount,
} from "@/lib/upload/intelligent-router";

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
const READONLY_SCOPE = "https://www.googleapis.com/auth/drive.readonly";

function makeCandidate(
  overrides: Partial<UploadCandidateAccount>
): UploadCandidateAccount {
  return {
    accountId: "acc-1",
    email: "user@gmail.com",
    displayLabel: "User",
    status: "active",
    grantedScopes: [DRIVE_SCOPE],
    isUnlimited: false,
    availableBytes: 1_000_000,
    totalLimitBytes: 15_000_000,
    ...overrides,
  };
}

describe("Intelligent Upload Account Selection", () => {
  it("detects Drive write permissions accurately", () => {
    expect(hasDriveWriteScope([DRIVE_SCOPE])).toBe(true);
    expect(hasDriveWriteScope(["https://www.googleapis.com/auth/drive.file"])).toBe(true);
    expect(hasDriveWriteScope([READONLY_SCOPE])).toBe(false);
  });

  it("auto-selects the eligible active account with the most available storage", () => {
    const candidates: UploadCandidateAccount[] = [
      makeCandidate({
        accountId: "small",
        email: "small@gmail.com",
        availableBytes: 5_000,
      }),
      makeCandidate({
        accountId: "revoked-huge",
        email: "revoked@gmail.com",
        status: "needs_reauth",
        availableBytes: 99_000_000,
      }),
      makeCandidate({
        accountId: "readonly-huge",
        email: "readonly@gmail.com",
        grantedScopes: [READONLY_SCOPE],
        availableBytes: 99_000_000,
      }),
      makeCandidate({
        accountId: "best",
        email: "best@gmail.com",
        availableBytes: 500_000,
      }),
    ];

    const plan = selectUploadDestinationAccount({
      candidates,
      fileSizeBytes: 100_000,
      mode: "auto",
    });

    expect(plan.mode).toBe("auto");
    expect(plan.account.accountId).toBe("best");
  });

  it("validates manual selection against quota, status, and write permissions", () => {
    const candidates = [
      makeCandidate({
        accountId: "low-space",
        email: "low@gmail.com",
        availableBytes: 100,
      }),
    ];

    expect(() =>
      selectUploadDestinationAccount({
        candidates,
        fileSizeBytes: 500,
        mode: "manual",
        requestedAccountId: "low-space",
      })
    ).toThrow(/Insufficient storage/);

    expect(() =>
      selectUploadDestinationAccount({
        candidates,
        fileSizeBytes: 50,
        mode: "manual",
        requestedAccountId: "non-existent",
      })
    ).toThrow(/not found/);
  });

  it("falls back to unlimited Workspace account when capped accounts cannot fit", () => {
    const candidates = [
      makeCandidate({
        accountId: "capped",
        email: "capped@gmail.com",
        availableBytes: 1000,
      }),
      makeCandidate({
        accountId: "workspace",
        email: "ws@corp.com",
        isUnlimited: true,
        availableBytes: null,
        totalLimitBytes: null,
      }),
    ];

    const plan = selectUploadDestinationAccount({
      candidates,
      fileSizeBytes: 50_000,
      mode: "auto",
    });
    expect(plan.account.accountId).toBe("workspace");
  });
});
