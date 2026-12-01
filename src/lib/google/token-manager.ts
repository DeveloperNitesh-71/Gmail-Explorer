import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/lib/security/encryption";
import { getServerEnv } from "@/lib/env";
import { recordAuditLog } from "@/lib/security/audit";

const REFRESH_BUFFER_MS = 5 * 60 * 1000;

export class GoogleReauthRequiredError extends Error {
  readonly accountId: string;
  constructor(accountId: string, message = "Google account requires reauthorization.") {
    super(message);
    this.name = "GoogleReauthRequiredError";
    this.accountId = accountId;
  }
}

interface EncryptedAccountTokenRow {
  id: string;
  user_id: string;
  google_user_id: string;
  email: string;
  status: string;
  encrypted_access_token: string | null;
  access_token_iv: string | null;
  access_token_tag: string | null;
  access_token_expires_at: string | null;
  encrypted_refresh_token: string;
  refresh_token_iv: string;
  refresh_token_tag: string;
}

export function buildTokenAad(userId: string, googleUserId: string): string {
  return `${userId}:${googleUserId}`;
}

export function isTokenExpiringSoon(
  expiresAtIso: string | null,
  nowMs = Date.now()
): boolean {
  if (!expiresAtIso) return true;
  const expiresMs = new Date(expiresAtIso).getTime();
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs - REFRESH_BUFFER_MS <= nowMs;
}

export async function refreshGoogleAccessToken(params: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<{
  accessToken: string;
  expiresAtIso: string;
  rotatedRefreshToken?: string;
  scope?: string;
}> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    refresh_token: params.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  const data = await res.json();
  if (!res.ok) {
    const errCode = String(data?.error ?? "token_refresh_failed");
    const errDesc = String(data?.error_description ?? "Unable to refresh Google token");
    const err = new Error(`${errCode}: ${errDesc}`) as Error & { code?: string };
    err.code = errCode;
    throw err;
  }

  const expiresInSec = Number(data.expires_in ?? 3600);
  const expiresAtIso = new Date(Date.now() + expiresInSec * 1000).toISOString();

  return {
    accessToken: String(data.access_token),
    expiresAtIso,
    rotatedRefreshToken: data.refresh_token ? String(data.refresh_token) : undefined,
    scope: data.scope ? String(data.scope) : undefined,
  };
}

/**
 * Returns a valid decrypted Google access token for a connected account owned by userId,
 * automatically refreshing via the encrypted refresh_token when near expiry.
 */
export async function getValidGoogleAccessToken(
  connectedAccountId: string,
  expectedUserId: string
): Promise<{ accessToken: string; email: string }> {
  const env = getServerEnv();
  const admin = createSupabaseAdminClient();

  const { data: account, error } = await admin
    .from("connected_accounts")
    .select(
      "id, user_id, google_user_id, email, status, encrypted_access_token, access_token_iv, access_token_tag, access_token_expires_at, encrypted_refresh_token, refresh_token_iv, refresh_token_tag"
    )
    .eq("id", connectedAccountId)
    .eq("user_id", expectedUserId)
    .maybeSingle<EncryptedAccountTokenRow>();

  if (error || !account) {
    throw new Error("Connected Google account not found.");
  }

  if (account.status === "needs_reauth" || account.status === "revoked" || account.status === "disconnected") {
    throw new GoogleReauthRequiredError(account.id);
  }

  const aad = buildTokenAad(account.user_id, account.google_user_id);

  if (
    account.encrypted_access_token &&
    account.access_token_iv &&
    account.access_token_tag &&
    !isTokenExpiringSoon(account.access_token_expires_at)
  ) {
    const accessToken = decryptSecret(
      {
        ciphertext: account.encrypted_access_token,
        iv: account.access_token_iv,
        tag: account.access_token_tag,
      },
      { aad, hexKey: env.TOKEN_ENCRYPTION_KEY }
    );
    return { accessToken, email: account.email };
  }

  const refreshToken = decryptSecret(
    {
      ciphertext: account.encrypted_refresh_token,
      iv: account.refresh_token_iv,
      tag: account.refresh_token_tag,
    },
    { aad, hexKey: env.TOKEN_ENCRYPTION_KEY }
  );

  try {
    const refreshed = await refreshGoogleAccessToken({
      refreshToken,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    });

    const encAccess = encryptSecret(refreshed.accessToken, {
      aad,
      hexKey: env.TOKEN_ENCRYPTION_KEY,
    });

    const updatePayload: Record<string, unknown> = {
      encrypted_access_token: encAccess.ciphertext,
      access_token_iv: encAccess.iv,
      access_token_tag: encAccess.tag,
      access_token_expires_at: refreshed.expiresAtIso,
      status: "active",
      last_error_code: null,
      last_error_message: null,
    };

    if (refreshed.rotatedRefreshToken) {
      const encRefresh = encryptSecret(refreshed.rotatedRefreshToken, {
        aad,
        hexKey: env.TOKEN_ENCRYPTION_KEY,
      });
      updatePayload.encrypted_refresh_token = encRefresh.ciphertext;
      updatePayload.refresh_token_iv = encRefresh.iv;
      updatePayload.refresh_token_tag = encRefresh.tag;
    }

    if (refreshed.scope) {
      updatePayload.granted_scopes = refreshed.scope.split(/\s+/).filter(Boolean);
    }

    await admin
      .from("connected_accounts")
      .update(updatePayload)
      .eq("id", account.id)
      .eq("user_id", expectedUserId);

    return { accessToken: refreshed.accessToken, email: account.email };
  } catch (err) {
    const typedErr = err as Error & { code?: string };
    const isRevoked =
      typedErr.code === "invalid_grant" ||
      typedErr.message.includes("invalid_grant");

    if (isRevoked) {
      await admin
        .from("connected_accounts")
        .update({
          status: "needs_reauth",
          last_error_code: "invalid_grant",
          last_error_message:
            "Refresh token expired or revoked. Reauthorization required.",
        })
        .eq("id", account.id)
        .eq("user_id", expectedUserId);

      await recordAuditLog({
        userId: expectedUserId,
        eventType: "google_account.reauth_required",
        resourceType: "connected_account",
        resourceId: account.id,
        metadata: { email: account.email, reason: "invalid_grant" },
      });

      throw new GoogleReauthRequiredError(account.id);
    }

    throw err;
  }
}

/**
 * Fetches Google Drive about.get storage quota using an active access token.
 * Gracefully returns null if Drive API is not enabled or quota cannot be read yet.
 */
export async function fetchDriveStorageQuotaSnapshot(accessToken: string): Promise<{
  totalLimitBytes: number | null;
  totalUsedBytes: number;
  driveUsedBytes: number;
  driveTrashBytes: number;
  availableBytes: number | null;
  isUnlimited: boolean;
} | null> {
  const res = await fetch(
    "https://www.googleapis.com/drive/v3/about?fields=storageQuota",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );

  if (!res.ok) {
    return null;
  }

  const data = await res.json();
  const quota = data?.storageQuota;
  if (!quota) return null;

  const limitRaw = quota.limit !== undefined && quota.limit !== null ? Number(quota.limit) : null;
  const totalLimitBytes = limitRaw !== null && !Number.isNaN(limitRaw) && limitRaw > 0 ? limitRaw : null;
  const totalUsedBytes = Number(quota.usage ?? 0) || 0;
  const driveUsedBytes = Number(quota.usageInDrive ?? 0) || 0;
  const driveTrashBytes = Number(quota.usageInDriveTrash ?? 0) || 0;
  const isUnlimited = totalLimitBytes === null;
  const availableBytes =
    totalLimitBytes !== null ? Math.max(0, totalLimitBytes - totalUsedBytes) : null;

  return {
    totalLimitBytes,
    totalUsedBytes,
    driveUsedBytes,
    driveTrashBytes,
    availableBytes,
    isUnlimited,
  };
}
