import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  AttachmentRecord,
  ConnectedAccountSafe,
  EmailRecord,
  FileRecord,
} from "@/types/database";

export interface UnifiedSearchParams {
  query: string;
  accountId?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  entityType?: "all" | "files" | "emails" | "attachments" | "accounts";
  limit?: number;
}

export interface UnifiedSearchResults {
  query: string;
  accounts: ConnectedAccountSafe[];
  files: FileRecord[];
  emails: EmailRecord[];
  attachments: AttachmentRecord[];
}

/**
 * Searches across files, emails (subjects/senders/recipients), attachments,
 * file types, and connected account names/emails strictly scoped to userId.
 */
export async function executeUnifiedSearch(
  userId: string,
  params: UnifiedSearchParams
): Promise<UnifiedSearchResults> {
  const q = params.query.trim();
  const limit = Math.min(100, Math.max(1, params.limit ?? 25));
  const entityType = params.entityType ?? "all";
  const admin = createSupabaseAdminClient();

  if (!q) {
    return {
      query: "",
      accounts: [],
      files: [],
      emails: [],
      attachments: [],
    };
  }

  const safePattern = `%${q.replace(/[%_,()]/g, "")}%`;

  const { data: userAccounts } = await admin
    .from("connected_accounts_safe")
    .select("*")
    .eq("user_id", userId)
    .neq("status", "disconnected");

  const allAccounts = (userAccounts as ConnectedAccountSafe[] | null) ?? [];
  const matchingAccountIds = allAccounts
    .filter((a) =>
      `${a.email} ${a.display_name ?? ""} ${a.account_label ?? ""}`
        .toLowerCase()
        .includes(q.toLowerCase())
    )
    .map((a) => a.id);

  const matchedAccounts =
    entityType === "all" || entityType === "accounts"
      ? allAccounts.filter((a) => matchingAccountIds.includes(a.id))
      : [];

  let files: FileRecord[] = [];
  if (entityType === "all" || entityType === "files") {
    let fq = admin
      .from("files")
      .select("*")
      .eq("user_id", userId)
      .eq("is_trashed", false)
      .order("external_modified_at", { ascending: false, nullsFirst: false })
      .limit(limit);

    if (params.accountId) fq = fq.eq("connected_account_id", params.accountId);
    if (params.dateFrom) fq = fq.gte("external_modified_at", params.dateFrom);
    if (params.dateTo) fq = fq.lte("external_modified_at", params.dateTo);

    if (matchingAccountIds.length > 0 && !params.accountId) {
      fq = fq.or(
        `name.ilike.${safePattern},mime_type.ilike.${safePattern},file_category.ilike.${safePattern},connected_account_id.in.(${matchingAccountIds.join(",")})`
      );
    } else {
      fq = fq.or(
        `name.ilike.${safePattern},mime_type.ilike.${safePattern},file_category.ilike.${safePattern}`
      );
    }

    const { data } = await fq;
    files = (data as FileRecord[] | null) ?? [];
  }

  let emails: EmailRecord[] = [];
  if (entityType === "all" || entityType === "emails") {
    let eq = admin
      .from("emails")
      .select("*")
      .eq("user_id", userId)
      .eq("is_trash", false)
      .order("internal_date", { ascending: false })
      .limit(limit);

    if (params.accountId) eq = eq.eq("connected_account_id", params.accountId);
    if (params.dateFrom) eq = eq.gte("internal_date", params.dateFrom);
    if (params.dateTo) eq = eq.lte("internal_date", params.dateTo);

    eq = eq.or(
      `subject.ilike.${safePattern},from_email.ilike.${safePattern},from_name.ilike.${safePattern},snippet.ilike.${safePattern}`
    );

    const { data } = await eq;
    emails = (data as EmailRecord[] | null) ?? [];
  }

  let attachments: AttachmentRecord[] = [];
  if (entityType === "all" || entityType === "attachments") {
    let aq = admin
      .from("attachments")
      .select("*")
      .eq("user_id", userId)
      .order("email_date", { ascending: false })
      .limit(limit);

    if (params.accountId) aq = aq.eq("connected_account_id", params.accountId);
    if (params.dateFrom) aq = aq.gte("email_date", params.dateFrom);
    if (params.dateTo) aq = aq.lte("email_date", params.dateTo);

    aq = aq.or(
      `filename.ilike.${safePattern},email_subject.ilike.${safePattern},sender_email.ilike.${safePattern},mime_type.ilike.${safePattern}`
    );

    const { data } = await aq;
    attachments = (data as AttachmentRecord[] | null) ?? [];
  }

  return {
    query: q,
    accounts: matchedAccounts,
    files,
    emails,
    attachments,
  };
}
