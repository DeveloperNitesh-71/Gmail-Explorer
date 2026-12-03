import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";
import { verifySameOrigin } from "@/lib/security/csrf";
import { encryptSecret, sha256Hex } from "@/lib/security/encryption";
import {
  OAUTH_BINDING_COOKIE,
  buildGoogleAuthorizationUrl,
  generateOAuthState,
  generatePkcePair,
  isGoogleOAuthConfigured,
  resolveGoogleRedirectUri,
  signOAuthBindingCookie,
} from "@/lib/google/oauth";

const ConnectRequestSchema = z
  .object({
    reconnectAccountId: z.string().uuid().optional(),
  })
  .optional();

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Google OAuth credentials (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET) are not configured in .env.local yet.",
      },
      { status: 503 }
    );
  }

  let body: unknown = undefined;
  try {
    const text = await request.text();
    if (text) {
      body = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = ConnectRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid connection request parameters." },
      { status: 400 }
    );
  }

  const reconnectAccountId = parsed.data?.reconnectAccountId;
  let loginHint: string | undefined;

  if (reconnectAccountId) {
    const { data: existing } = await supabase
      .from("connected_accounts_safe")
      .select("id, email")
      .eq("id", reconnectAccountId)
      .eq("user_id", user.id)
      .maybeSingle<{ id: string; email: string }>();

    if (!existing) {
      return NextResponse.json(
        { error: "Connected account not found." },
        { status: 404 }
      );
    }
    loginHint = existing.email;
  }

  const env = getServerEnv();
  const state = generateOAuthState();
  const stateHash = sha256Hex(state);
  const { codeVerifier, codeChallenge } = generatePkcePair();

  const encryptedVerifier = encryptSecret(codeVerifier, {
    aad: user.id,
    hexKey: env.TOKEN_ENCRYPTION_KEY,
  });

  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const admin = createSupabaseAdminClient();

  const { error: insertError } = await admin.from("oauth_states").insert({
    user_id: user.id,
    state_hash: stateHash,
    code_verifier_encrypted: encryptedVerifier.ciphertext,
    code_verifier_iv: encryptedVerifier.iv,
    code_verifier_tag: encryptedVerifier.tag,
    reconnect_account_id: reconnectAccountId ?? null,
    expires_at: expiresAt,
  });

  if (insertError) {
    console.error("[google/connect] Failed to insert oauth_states:", insertError.message);
    return NextResponse.json(
      { error: `Failed to initialize OAuth session: ${insertError.message}` },
      { status: 500 }
    );
  }

  const redirectUri = resolveGoogleRedirectUri(request, env.GOOGLE_REDIRECT_URI);
  const authorizationUrl = buildGoogleAuthorizationUrl({
    clientId: env.GOOGLE_CLIENT_ID,
    redirectUri,
    state,
    codeChallenge,
    loginHint,
  });

  const bindingValue = signOAuthBindingCookie(
    state,
    user.id,
    env.OAUTH_STATE_SECRET
  );

  const response = NextResponse.json({ authorizationUrl });
  response.cookies.set(OAUTH_BINDING_COOKIE, bindingValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/google",
    maxAge: 600,
  });

  return response;
}
