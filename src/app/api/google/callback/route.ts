import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";
import { decryptSecret, encryptSecret, sha256Hex } from "@/lib/security/encryption";
import { extractRequestIp, recordAuditLog } from "@/lib/security/audit";
import {
  OAUTH_BINDING_COOKIE,
  exchangeGoogleAuthCode,
  fetchGoogleUserInfo,
  isGoogleOAuthConfigured,
  resolveGoogleRedirectUri,
  resolveRequestOrigin,
  verifyOAuthBindingCookie,
} from "@/lib/google/oauth";
import {
  buildTokenAad,
  fetchDriveStorageQuotaSnapshot,
} from "@/lib/google/token-manager";

interface OAuthStateRow {
  id: string;
  user_id: string;
  code_verifier_encrypted: string;
  code_verifier_iv: string;
  code_verifier_tag: string;
  reconnect_account_id: string | null;
  expires_at: string;
}

function redirectWithCleanup(origin: string, path: string): NextResponse {
  const res = NextResponse.redirect(`${origin}${path}`);
  res.cookies.delete(OAUTH_BINDING_COOKIE);
  return res;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin: rawUrlOrigin } = new URL(request.url);
  const origin = resolveRequestOrigin(request) ?? rawUrlOrigin;
  const oauthError = searchParams.get("error");
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return redirectWithCleanup(origin, "/login?next=/accounts");
  }

  if (oauthError) {
    return redirectWithCleanup(
      origin,
      `/accounts?error=${encodeURIComponent(oauthError)}`
    );
  }

  if (!code || !state || !isGoogleOAuthConfigured()) {
    return redirectWithCleanup(origin, "/accounts?error=invalid_callback");
  }

  const env = getServerEnv();
  const bindingCookie = request.cookies.get(OAUTH_BINDING_COOKIE)?.value;
  const bindingValid = verifyOAuthBindingCookie(
    bindingCookie,
    state,
    user.id,
    env.OAUTH_STATE_SECRET
  );

  if (!bindingValid) {
    return redirectWithCleanup(origin, "/accounts?error=invalid_state_binding");
  }

  const admin = createSupabaseAdminClient();
  const stateHash = sha256Hex(state);
  const nowIso = new Date().toISOString();

  // Atomically consume single-use OAuth state row
  const { data: stateRow, error: stateError } = await admin
    .from("oauth_states")
    .update({ consumed_at: nowIso })
    .eq("state_hash", stateHash)
    .eq("user_id", user.id)
    .is("consumed_at", null)
    .gt("expires_at", nowIso)
    .select(
      "id, user_id, code_verifier_encrypted, code_verifier_iv, code_verifier_tag, reconnect_account_id, expires_at"
    )
    .maybeSingle<OAuthStateRow>();

  if (stateError || !stateRow) {
    return redirectWithCleanup(origin, "/accounts?error=expired_or_used_state");
  }

  try {
    const codeVerifier = decryptSecret(
      {
        ciphertext: stateRow.code_verifier_encrypted,
        iv: stateRow.code_verifier_iv,
        tag: stateRow.code_verifier_tag,
      },
      { aad: user.id, hexKey: env.TOKEN_ENCRYPTION_KEY }
    );

    const redirectUri = resolveGoogleRedirectUri(
      request,
      env.GOOGLE_REDIRECT_URI
    );
    const tokens = await exchangeGoogleAuthCode({
      code,
      codeVerifier,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri,
    });

    const userInfo = await fetchGoogleUserInfo(tokens.access_token);
    const aad = buildTokenAad(user.id, userInfo.sub);

    // If reauthorizing an existing connected account, enforce same Google sub
    let existingEncryptedRefresh: {
      encrypted_refresh_token: string;
      refresh_token_iv: string;
      refresh_token_tag: string;
      google_user_id: string;
    } | null = null;

    if (stateRow.reconnect_account_id) {
      const { data: existing } = await admin
        .from("connected_accounts")
        .select(
          "google_user_id, encrypted_refresh_token, refresh_token_iv, refresh_token_tag"
        )
        .eq("id", stateRow.reconnect_account_id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (!existing || existing.google_user_id !== userInfo.sub) {
        return redirectWithCleanup(origin, "/accounts?error=account_mismatch");
      }
      existingEncryptedRefresh = existing;
    }

    let refreshPayload: {
      ciphertext: string;
      iv: string;
      tag: string;
    };

    if (tokens.refresh_token) {
      const enc = encryptSecret(tokens.refresh_token, {
        aad,
        hexKey: env.TOKEN_ENCRYPTION_KEY,
      });
      refreshPayload = {
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        tag: enc.tag,
      };
    } else if (existingEncryptedRefresh) {
      refreshPayload = {
        ciphertext: existingEncryptedRefresh.encrypted_refresh_token,
        iv: existingEncryptedRefresh.refresh_token_iv,
        tag: existingEncryptedRefresh.refresh_token_tag,
      };
    } else {
      // Check if this Google account was previously linked and already has a refresh token
      const { data: prior } = await admin
        .from("connected_accounts")
        .select(
          "encrypted_refresh_token, refresh_token_iv, refresh_token_tag"
        )
        .eq("user_id", user.id)
        .eq("google_user_id", userInfo.sub)
        .maybeSingle();

      if (!prior) {
        return redirectWithCleanup(origin, "/accounts?error=missing_refresh_token");
      }

      refreshPayload = {
        ciphertext: prior.encrypted_refresh_token,
        iv: prior.refresh_token_iv,
        tag: prior.refresh_token_tag,
      };
    }

    const encryptedAccess = encryptSecret(tokens.access_token, {
      aad,
      hexKey: env.TOKEN_ENCRYPTION_KEY,
    });
    const accessExpiresAt = new Date(
      Date.now() + Number(tokens.expires_in ?? 3600) * 1000
    ).toISOString();
    const grantedScopes = (tokens.scope ?? "").split(/\s+/).filter(Boolean);

    const { data: savedAccount, error: upsertError } = await admin
      .from("connected_accounts")
      .upsert(
        {
          user_id: user.id,
          google_user_id: userInfo.sub,
          email: userInfo.email,
          display_name: userInfo.name ?? null,
          avatar_url: userInfo.picture ?? null,
          granted_scopes: grantedScopes,
          encrypted_access_token: encryptedAccess.ciphertext,
          access_token_iv: encryptedAccess.iv,
          access_token_tag: encryptedAccess.tag,
          access_token_expires_at: accessExpiresAt,
          encrypted_refresh_token: refreshPayload.ciphertext,
          refresh_token_iv: refreshPayload.iv,
          refresh_token_tag: refreshPayload.tag,
          encryption_key_version: 1,
          status: "active",
          last_error_code: null,
          last_error_message: null,
        },
        { onConflict: "user_id,google_user_id" }
      )
      .select("id")
      .single<{ id: string }>();

    if (upsertError || !savedAccount) {
      return redirectWithCleanup(origin, "/accounts?error=account_save_failed");
    }

    // Fetch live Drive storage quota snapshot when Drive scope is granted
    const quota = await fetchDriveStorageQuotaSnapshot(tokens.access_token);
    if (quota) {
      await admin.from("storage_statistics").upsert(
        {
          user_id: user.id,
          connected_account_id: savedAccount.id,
          total_limit_bytes: quota.totalLimitBytes,
          total_used_bytes: quota.totalUsedBytes,
          drive_used_bytes: quota.driveUsedBytes,
          drive_trash_bytes: quota.driveTrashBytes,
          available_bytes: quota.availableBytes,
          is_unlimited: quota.isUnlimited,
          captured_at: new Date().toISOString(),
        },
        { onConflict: "connected_account_id" }
      );

      await admin
        .from("connected_accounts")
        .update({ last_quota_sync_at: new Date().toISOString() })
        .eq("id", savedAccount.id)
        .eq("user_id", user.id);
    }

    await recordAuditLog({
      userId: user.id,
      eventType: stateRow.reconnect_account_id
        ? "google_account.reauthorized"
        : "google_account.connected",
      resourceType: "connected_account",
      resourceId: savedAccount.id,
      ipAddress: extractRequestIp(request),
      metadata: { email: userInfo.email, scopesCount: grantedScopes.length },
    });

    return redirectWithCleanup(origin, "/accounts?connected=1");
  } catch (err) {
    console.error("[google/callback] OAuth callback failure:", err);
    return redirectWithCleanup(origin, "/accounts?error=token_exchange_failed");
  }
}
