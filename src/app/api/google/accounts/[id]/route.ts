import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";
import { verifySameOrigin } from "@/lib/security/csrf";
import { decryptSecret } from "@/lib/security/encryption";
import { extractRequestIp, recordAuditLog } from "@/lib/security/audit";
import { revokeGoogleToken } from "@/lib/google/oauth";
import {
  GoogleReauthRequiredError,
  buildTokenAad,
  fetchDriveStorageQuotaSnapshot,
  getValidGoogleAccessToken,
} from "@/lib/google/token-manager";

const PatchAccountSchema = z.object({
  accountLabel: z.string().trim().max(50, "Label must be 50 characters or fewer."),
});

const PostAccountActionSchema = z.object({
  action: z.enum(["refresh_quota"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid account id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = PatchAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid label." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: updated, error } = await admin
    .from("connected_accounts")
    .update({
      account_label: parsed.data.accountLabel || null,
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id, account_label")
    .maybeSingle();

  if (error || !updated) {
    return NextResponse.json(
      { error: "Connected account not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ account: updated });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid account id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = PostAccountActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  }

  try {
    const { accessToken } = await getValidGoogleAccessToken(id, user.id);
    const quota = await fetchDriveStorageQuotaSnapshot(accessToken);

    if (!quota) {
      return NextResponse.json(
        {
          error:
            "Unable to read Drive quota. Verify Google Drive API is enabled for your OAuth client.",
        },
        { status: 502 }
      );
    }

    const admin = createSupabaseAdminClient();
    const nowIso = new Date().toISOString();

    await admin.from("storage_statistics").upsert(
      {
        user_id: user.id,
        connected_account_id: id,
        total_limit_bytes: quota.totalLimitBytes,
        total_used_bytes: quota.totalUsedBytes,
        drive_used_bytes: quota.driveUsedBytes,
        drive_trash_bytes: quota.driveTrashBytes,
        available_bytes: quota.availableBytes,
        is_unlimited: quota.isUnlimited,
        captured_at: nowIso,
      },
      { onConflict: "connected_account_id" }
    );

    await admin
      .from("connected_accounts")
      .update({ last_quota_sync_at: nowIso, status: "active" })
      .eq("id", id)
      .eq("user_id", user.id);

    return NextResponse.json({ storage: quota, capturedAt: nowIso });
  } catch (err) {
    if (err instanceof GoogleReauthRequiredError) {
      return NextResponse.json(
        { error: err.message, code: "needs_reauth" },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: "Failed to refresh Google account status." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid account id." }, { status: 400 });
  }

  const env = getServerEnv();
  const admin = createSupabaseAdminClient();

  const { data: account, error: loadError } = await admin
    .from("connected_accounts")
    .select(
      "id, user_id, google_user_id, email, encrypted_refresh_token, refresh_token_iv, refresh_token_tag"
    )
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (loadError || !account) {
    return NextResponse.json(
      { error: "Connected account not found." },
      { status: 404 }
    );
  }

  // Best-effort revocation at Google OAuth endpoint before deleting local records
  let revokedAtGoogle = false;
  try {
    const refreshToken = decryptSecret(
      {
        ciphertext: account.encrypted_refresh_token,
        iv: account.refresh_token_iv,
        tag: account.refresh_token_tag,
      },
      {
        aad: buildTokenAad(account.user_id, account.google_user_id),
        hexKey: env.TOKEN_ENCRYPTION_KEY,
      }
    );
    revokedAtGoogle = await revokeGoogleToken(refreshToken);
  } catch {
    revokedAtGoogle = false;
  }

  // Cascade deletes synced files, folders, emails, attachments, storage_statistics, favorites, sync_jobs
  const { error: deleteError } = await admin
    .from("connected_accounts")
    .delete()
    .eq("id", account.id)
    .eq("user_id", user.id);

  if (deleteError) {
    return NextResponse.json(
      { error: "Failed to disconnect Google account." },
      { status: 500 }
    );
  }

  await recordAuditLog({
    userId: user.id,
    eventType: "google_account.disconnected",
    resourceType: "connected_account",
    resourceId: account.id,
    ipAddress: extractRequestIp(request),
    metadata: { email: account.email, revokedAtGoogle },
  });

  return NextResponse.json({ disconnected: true, revokedAtGoogle });
}
