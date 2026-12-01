import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { getValidGoogleAccessToken } from "@/lib/google/token-manager";
import {
  createPhotosPickerSession,
  getPhotosPickerSession,
  listAllPickedMediaItems,
  mapPickedMediaItemToFileRow,
} from "@/lib/google/photos-picker";

const CreateSessionSchema = z.object({
  accountId: z.string().uuid(),
});

export async function POST(request: Request) {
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

  const body = await request.json().catch(() => null);
  const parsed = CreateSessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid accountId is required." }, { status: 400 });
  }

  const { data: account } = await supabase
    .from("connected_accounts_safe")
    .select("id, granted_scopes, status")
    .eq("id", parsed.data.accountId)
    .eq("user_id", user.id)
    .maybeSingle<{ id: string; granted_scopes: string[]; status: string }>();

  if (!account) {
    return NextResponse.json({ error: "Connected account not found." }, { status: 404 });
  }

  const hasScope = account.granted_scopes.some((s) =>
    s.includes("photospicker.mediaitems.readonly")
  );
  if (!hasScope) {
    return NextResponse.json(
      {
        error:
          "Google Photos Picker permission is missing for this account. Click Reauthorize on Connected Accounts first.",
      },
      { status: 403 }
    );
  }

  try {
    const { accessToken } = await getValidGoogleAccessToken(account.id, user.id);
    const session = await createPhotosPickerSession(accessToken);

    const { data: savedSession, error: insertErr } = await supabase
      .from("photos_picker_sessions")
      .insert({
        user_id: user.id,
        connected_account_id: account.id,
        google_session_id: session.id,
        picker_uri: session.pickerUri,
        media_items_set: Boolean(session.mediaItemsSet),
        expire_time: session.expireTime,
      })
      .select("id, google_session_id, picker_uri, expire_time")
      .single();

    if (insertErr || !savedSession) {
      return NextResponse.json(
        { error: "Failed to persist Google Photos Picker session." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      sessionId: savedSession.id,
      googleSessionId: savedSession.google_session_id,
      pickerUri: savedSession.picker_uri,
      expireTime: savedSession.expire_time,
      pollingConfig: session.pollingConfig ?? { pollInterval: "3s" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to create Google Photos Picker session.",
      },
      { status: 502 }
    );
  }
}

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const sessionId = request.nextUrl.searchParams.get("sessionId");
  if (!sessionId || !z.string().uuid().safeParse(sessionId).success) {
    return NextResponse.json({ error: "Valid sessionId is required." }, { status: 400 });
  }

  const { data: sessionRow } = await supabase
    .from("photos_picker_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("user_id", user.id)
    .maybeSingle<{
      id: string;
      connected_account_id: string;
      google_session_id: string;
      media_items_set: boolean;
      expire_time: string;
    }>();

  if (!sessionRow) {
    return NextResponse.json({ error: "Picker session not found." }, { status: 404 });
  }

  const startedAtIso = new Date().toISOString();
  const startedAtMs = Date.now();

  try {
    const { accessToken } = await getValidGoogleAccessToken(
      sessionRow.connected_account_id,
      user.id
    );

    const liveSession = await getPhotosPickerSession(
      accessToken,
      sessionRow.google_session_id
    );

    if (!liveSession.mediaItemsSet) {
      return NextResponse.json({
        mediaItemsSet: false,
        importedCount: 0,
      });
    }

    const pickedItems = await listAllPickedMediaItems(
      accessToken,
      sessionRow.google_session_id
    );

    const fileRows = pickedItems.map((item) =>
      mapPickedMediaItemToFileRow(
        user.id,
        sessionRow.connected_account_id,
        item,
        liveSession.expireTime || sessionRow.expire_time
      )
    );

    if (fileRows.length > 0) {
      const admin = createSupabaseAdminClient();
      const { error: upsertErr } = await admin.from("files").upsert(fileRows, {
        onConflict: "connected_account_id,source_provider,external_file_id",
      });
      if (upsertErr) {
        return NextResponse.json(
          { error: `Failed to store selected Photos: ${upsertErr.message}` },
          { status: 500 }
        );
      }

      await admin.from("sync_history").insert({
        user_id: user.id,
        connected_account_id: sessionRow.connected_account_id,
        job_type: "photos_picker",
        status: "completed",
        items_processed: fileRows.length,
        items_added: fileRows.length,
        duration_ms: Date.now() - startedAtMs,
        started_at: startedAtIso,
        finished_at: new Date().toISOString(),
      });
    }

    await supabase
      .from("photos_picker_sessions")
      .update({
        media_items_set: true,
        expire_time: liveSession.expireTime || sessionRow.expire_time,
      })
      .eq("id", sessionRow.id)
      .eq("user_id", user.id);

    return NextResponse.json({
      mediaItemsSet: true,
      importedCount: fileRows.length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to poll Google Photos Picker session.",
      },
      { status: 502 }
    );
  }
}
