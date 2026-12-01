export interface UploadCandidateAccount {
  accountId: string;
  email: string;
  displayLabel: string;
  status: string;
  grantedScopes: string[];
  isUnlimited: boolean;
  availableBytes: number | null;
  totalLimitBytes: number | null;
}

export interface UploadPlanResult {
  account: UploadCandidateAccount;
  mode: "manual" | "auto";
  reason: string;
}

export function hasDriveWriteScope(scopes: string[]): boolean {
  return scopes.some(
    (s) =>
      s === "https://www.googleapis.com/auth/drive" ||
      s === "https://www.googleapis.com/auth/drive.file"
  );
}

/**
 * Evaluates connected Google accounts for upload eligibility (active status,
 * Drive write permissions, and available storage quota) and chooses either
 * the user-specified account ("manual") or the eligible account with the most
 * available storage ("auto").
 */
export function selectUploadDestinationAccount(params: {
  candidates: UploadCandidateAccount[];
  fileSizeBytes: number;
  mode: "manual" | "auto";
  requestedAccountId?: string;
  safetyBufferBytes?: number;
}): UploadPlanResult {
  const {
    candidates,
    fileSizeBytes,
    mode,
    requestedAccountId,
    safetyBufferBytes = 0,
  } = params;

  if (fileSizeBytes < 0 || !Number.isFinite(fileSizeBytes)) {
    throw new Error("Invalid file size.");
  }

  const requiredBytes = fileSizeBytes + safetyBufferBytes;

  if (mode === "manual") {
    if (!requestedAccountId) {
      throw new Error("Please select a destination Google account.");
    }
    const target = candidates.find((c) => c.accountId === requestedAccountId);
    if (!target) {
      throw new Error("Selected destination Google account was not found.");
    }
    if (target.status !== "active") {
      throw new Error(
        `Account ${target.email} is currently "${target.status}" and cannot accept uploads.`
      );
    }
    if (!hasDriveWriteScope(target.grantedScopes)) {
      throw new Error(
        `Account ${target.email} is missing Google Drive write permission. Reauthorize the account first.`
      );
    }
    if (!target.isUnlimited && target.totalLimitBytes !== null) {
      if (target.availableBytes === null || target.availableBytes < requiredBytes) {
        throw new Error(
          `Insufficient storage on ${target.email} for this file.`
        );
      }
    }
    return {
      account: target,
      mode: "manual",
      reason: `User selected ${target.email}`,
    };
  }

  // Auto mode: filter to active accounts with Drive write scope and sufficient space
  const eligible = candidates.filter((c) => {
    if (c.status !== "active") return false;
    if (!hasDriveWriteScope(c.grantedScopes)) return false;
    if (c.isUnlimited) return true;
    if (c.totalLimitBytes === null || c.availableBytes === null) return false;
    return c.availableBytes >= requiredBytes;
  });

  if (eligible.length === 0) {
    throw new Error(
      "No connected Google account has sufficient available storage and write permissions for this file."
    );
  }

  // Prefer accounts with the largest determinable available storage; fall back to unlimited Workspace accounts
  const determinable = eligible
    .filter((c) => !c.isUnlimited && c.availableBytes !== null)
    .sort((a, b) => (b.availableBytes ?? 0) - (a.availableBytes ?? 0));

  const winner = determinable[0] ?? eligible[0]!;
  return {
    account: winner,
    mode: "auto",
    reason: winner.isUnlimited
      ? `Auto-selected ${winner.email} (unlimited quota)`
      : `Auto-selected ${winner.email} (most available storage)`,
  };
}
