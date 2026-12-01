import { Suspense } from "react";
import { requireCurrentUser } from "@/lib/auth/session";
import { getApiKeysForUser } from "@/lib/explorer/queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ApiKeysManager } from "@/components/api/api-keys-manager";
import type { ApiLogRecord } from "@/types/database";

async function ApiManagementContent() {
  const user = await requireCurrentUser();
  const supabase = await createSupabaseServerClient();

  const [keys, { data: logs }] = await Promise.all([
    getApiKeysForUser(user.id),
    supabase
      .from("api_logs")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  // eslint-disable-next-line react-hooks/purity -- async Server Component renders once per request inside Suspense
  const serverNowMs = Date.now();

  return (
    <ApiKeysManager
      initialKeys={keys}
      initialLogs={(logs as ApiLogRecord[] | null) ?? []}
      serverNowMs={serverNowMs}
    />
  );
}

export default function ApiManagementPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 p-6 text-xs text-ink-muted">
          Loading API management console…
        </div>
      }
    >
      <ApiManagementContent />
    </Suspense>
  );
}
