import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  GmailApiError,
  getGmailMessage,
  getGmailProfile,
  listGmailHistoryPage,
  listGmailMessagesPage,
  parseGmailApiMessage,
  type ParsedEmailSummary,
} from "@/lib/google/gmail";
import {
  GoogleReauthRequiredError,
  getValidGoogleAccessToken,
} from "@/lib/google/token-manager";

export interface GmailSyncResult {
  accountId: string;
  mode: "initial" | "incremental";
  itemsProcessed: number;
  emailsSynced: number;
  attachmentsIndexed: number;
  itemsRemoved: number;
  durationMs: number;
}

async function fetchParsedMessagesInChunks(
  accessToken: string,
  messageIds: string[],
  chunkSize = 8
): Promise<ParsedEmailSummary[]> {
  const parsed: ParsedEmailSummary[] = [];

  for (let i = 0; i < messageIds.length; i += chunkSize) {
    const chunk = messageIds.slice(i, i + chunkSize);
    const results = await Promise.all(
      chunk.map(async (id) => {
        try {
          const msg = await getGmailMessage(accessToken, id, "full");
          return parseGmailApiMessage(msg);
        } catch (err) {
          if (err instanceof GmailApiError && err.status === 404) {
            return null;
          }
          throw err;
        }
      })
    );
    for (const item of results) {
      if (item) parsed.push(item);
    }
  }

  return parsed;
}

async function persistParsedEmails(
  userId: string,
  accountId: string,
  summaries: ParsedEmailSummary[]
): Promise<{ emailsSynced: number; attachmentsIndexed: number }> {
  if (summaries.length === 0) {
    return { emailsSynced: 0, attachmentsIndexed: 0 };
  }

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const emailRows = summaries.map((s) => ({
    user_id: userId,
    connected_account_id: accountId,
    gmail_message_id: s.gmailMessageId,
    gmail_thread_id: s.gmailThreadId,
    subject: s.subject,
    snippet: s.snippet,
    from_name: s.fromName,
    from_email: s.fromEmail,
    to_addresses: s.toAddresses,
    cc_addresses: s.ccAddresses,
    bcc_addresses: s.bccAddresses,
    label_ids: s.labelIds,
    is_read: s.isRead,
    is_starred: s.isStarred,
    is_important: s.isImportant,
    is_sent: s.isSent,
    is_draft: s.isDraft,
    is_spam: s.isSpam,
    is_trash: s.isTrash,
    has_attachments: s.hasAttachments,
    size_estimate: s.sizeEstimate,
    internal_date: s.internalDateIso,
    synced_at: nowIso,
  }));

  const { data: savedEmails, error: emailError } = await admin
    .from("emails")
    .upsert(emailRows, { onConflict: "connected_account_id,gmail_message_id" })
    .select("id, gmail_message_id");

  if (emailError || !savedEmails) {
    throw new Error(`Failed to upsert Gmail messages: ${emailError?.message ?? "unknown"}`);
  }

  const emailUuidByGmailId = new Map(
    savedEmails.map((row) => [row.gmail_message_id as string, row.id as string])
  );

  const attachmentRows: Array<Record<string, unknown>> = [];
  for (const s of summaries) {
    const emailUuid = emailUuidByGmailId.get(s.gmailMessageId);
    if (!emailUuid || s.attachments.length === 0) continue;

    for (const att of s.attachments) {
      attachmentRows.push({
        user_id: userId,
        connected_account_id: accountId,
        email_id: emailUuid,
        gmail_message_id: s.gmailMessageId,
        gmail_attachment_id: att.attachmentId,
        part_id: att.partId,
        filename: att.filename,
        mime_type: att.mimeType,
        attachment_category: att.category,
        size_bytes: att.sizeBytes,
        is_inline: att.isInline,
        content_id: att.contentId,
        email_subject: s.subject,
        sender_email: s.fromEmail,
        email_date: s.internalDateIso,
        synced_at: nowIso,
      });
    }
  }

  if (attachmentRows.length > 0) {
    const { error: attError } = await admin.from("attachments").upsert(attachmentRows, {
      onConflict: "email_id,part_id,gmail_attachment_id",
    });
    if (attError) {
      throw new Error(`Failed to upsert Gmail attachments: ${attError.message}`);
    }
  }

  return {
    emailsSynced: savedEmails.length,
    attachmentsIndexed: attachmentRows.length,
  };
}

/**
 * Runs initial or History API incremental Gmail synchronization for a connected account.
 * Indexes email and attachment metadata without downloading attachment binary payloads.
 */
export async function syncConnectedAccountGmail(
  userId: string,
  accountId: string,
  options?: { forceFull?: boolean; maxInitialMessages?: number }
): Promise<GmailSyncResult> {
  const startedAtMs = Date.now();
  const startedAtIso = new Date(startedAtMs).toISOString();
  const admin = createSupabaseAdminClient();

  const { data: account, error: accErr } = await admin
    .from("connected_accounts")
    .select("id, user_id, gmail_history_id")
    .eq("id", accountId)
    .eq("user_id", userId)
    .maybeSingle<{ id: string; user_id: string; gmail_history_id: string | null }>();

  if (accErr || !account) {
    throw new Error("Connected Google account not found.");
  }

  const useInitial = options?.forceFull || !account.gmail_history_id;
  const jobType = useInitial ? "initial_gmail" : "incremental_gmail";

  const { data: jobRow } = await admin
    .from("sync_jobs")
    .insert({
      user_id: userId,
      connected_account_id: accountId,
      job_type: jobType,
      status: "running",
      locked_at: startedAtIso,
      locked_by: "gmail-sync-runner",
    })
    .select("id")
    .single<{ id: string }>();

  let emailsSynced = 0;
  let attachmentsIndexed = 0;
  let itemsRemoved = 0;

  try {
    const { accessToken } = await getValidGoogleAccessToken(accountId, userId);
    let nextHistoryId = account.gmail_history_id;

    if (useInitial) {
      const profile = await getGmailProfile(accessToken);
      nextHistoryId = profile.historyId;

      const maxMessages = options?.maxInitialMessages ?? 120;
      const collectedIds: string[] = [];
      let pageToken: string | undefined;

      while (collectedIds.length < maxMessages) {
        const remaining = maxMessages - collectedIds.length;
        const page = await listGmailMessagesPage(accessToken, {
          pageToken,
          maxResults: Math.min(50, remaining),
          includeSpamTrash: true,
        });
        for (const msg of page.messages ?? []) {
          collectedIds.push(msg.id);
        }
        pageToken = page.nextPageToken;
        if (!pageToken || !(page.messages?.length)) break;
      }

      const summaries = await fetchParsedMessagesInChunks(accessToken, collectedIds);
      const saved = await persistParsedEmails(userId, accountId, summaries);
      emailsSynced = saved.emailsSynced;
      attachmentsIndexed = saved.attachmentsIndexed;
    } else {
      const changedIds = new Set<string>();
      const deletedIds = new Set<string>();
      let pageToken: string | undefined;
      let pages = 0;

      try {
        do {
          const hist = await listGmailHistoryPage(
            accessToken,
            account.gmail_history_id!,
            pageToken
          );
          if (hist.historyId) {
            nextHistoryId = hist.historyId;
          }

          for (const record of hist.history ?? []) {
            for (const added of record.messagesAdded ?? []) {
              changedIds.add(added.message.id);
              deletedIds.delete(added.message.id);
            }
            for (const lblAdd of record.labelsAdded ?? []) {
              changedIds.add(lblAdd.message.id);
            }
            for (const lblRem of record.labelsRemoved ?? []) {
              changedIds.add(lblRem.message.id);
            }
            for (const del of record.messagesDeleted ?? []) {
              deletedIds.add(del.message.id);
              changedIds.delete(del.message.id);
            }
          }

          pageToken = hist.nextPageToken;
          pages += 1;
        } while (pageToken && pages < 20);
      } catch (err) {
        if (err instanceof GmailApiError && err.status === 404) {
          await admin
            .from("connected_accounts")
            .update({ gmail_history_id: null })
            .eq("id", accountId);
          return syncConnectedAccountGmail(userId, accountId, {
            forceFull: true,
            maxInitialMessages: options?.maxInitialMessages,
          });
        }
        throw err;
      }

      if (deletedIds.size > 0) {
        const deletedList = Array.from(deletedIds);
        await admin
          .from("emails")
          .delete()
          .eq("connected_account_id", accountId)
          .in("gmail_message_id", deletedList);
        itemsRemoved = deletedList.length;
      }

      if (changedIds.size > 0) {
        const summaries = await fetchParsedMessagesInChunks(
          accessToken,
          Array.from(changedIds)
        );
        const saved = await persistParsedEmails(userId, accountId, summaries);
        emailsSynced = saved.emailsSynced;
        attachmentsIndexed = saved.attachmentsIndexed;
      }
    }

    const finishedIso = new Date().toISOString();
    const durationMs = Date.now() - startedAtMs;
    const itemsProcessed = emailsSynced + itemsRemoved;

    await admin
      .from("connected_accounts")
      .update({
        gmail_history_id: nextHistoryId,
        last_gmail_sync_at: finishedIso,
        status: "active",
        last_error_code: null,
        last_error_message: null,
      })
      .eq("id", accountId)
      .eq("user_id", userId);

    if (jobRow?.id) {
      await admin
        .from("sync_jobs")
        .update({ status: "completed", locked_at: null })
        .eq("id", jobRow.id);
    }

    await admin.from("sync_history").insert({
      user_id: userId,
      connected_account_id: accountId,
      sync_job_id: jobRow?.id ?? null,
      job_type: jobType,
      status: "completed",
      items_processed: itemsProcessed,
      items_added: emailsSynced,
      items_deleted: itemsRemoved,
      duration_ms: durationMs,
      started_at: startedAtIso,
      finished_at: finishedIso,
    });

    return {
      accountId,
      mode: useInitial ? "initial" : "incremental",
      itemsProcessed,
      emailsSynced,
      attachmentsIndexed,
      itemsRemoved,
      durationMs,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gmail synchronization failed.";
    const isReauth = err instanceof GoogleReauthRequiredError;

    if (isReauth) {
      await admin
        .from("connected_accounts")
        .update({
          status: "needs_reauth",
          last_error_code: "invalid_grant",
          last_error_message: message,
        })
        .eq("id", accountId)
        .eq("user_id", userId);
    }

    if (jobRow?.id) {
      await admin
        .from("sync_jobs")
        .update({ status: "failed", error_message: message, locked_at: null })
        .eq("id", jobRow.id);
    }

    await admin.from("sync_history").insert({
      user_id: userId,
      connected_account_id: accountId,
      sync_job_id: jobRow?.id ?? null,
      job_type: jobType,
      status: "failed",
      items_processed: emailsSynced + itemsRemoved,
      duration_ms: Date.now() - startedAtMs,
      error_code: isReauth ? "invalid_grant" : "gmail_sync_failed",
      error_message: message,
      started_at: startedAtIso,
      finished_at: new Date().toISOString(),
    });

    throw err;
  }
}
