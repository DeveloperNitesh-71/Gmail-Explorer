import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";
import { requireCurrentUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatDateShort } from "@/lib/explorer/format";
import { Card } from "@/components/ui/card";
import { SettingsForm } from "@/components/explorer/settings-form";

interface AuditLogRow {
  id: number;
  event_type: string;
  resource_type: string | null;
  resource_id: string | null;
  ip_address: string | null;
  created_at: string;
}

async function SettingsContent() {
  const user = await requireCurrentUser();
  const supabase = await createSupabaseServerClient();

  const { data: auditLogs } = await supabase
    .from("audit_logs")
    .select("id, event_type, resource_type, resource_id, ip_address, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(30);

  const logs = (auditLogs as AuditLogRow[] | null) ?? [];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-ink">
          Settings
        </h1>
        <p className="text-xs text-ink-secondary">
          Manage your profile, Explorer layout, theme preferences, and security
          activity log.
        </p>
      </div>

      <SettingsForm
        email={user.email}
        fullName={user.fullName}
        themePreference={user.themePreference}
        defaultViewMode={user.defaultViewMode}
      />

      <Card className="max-w-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between bg-surface-alt">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <h2 className="text-xs font-semibold text-ink">
              Security &amp; Audit Activity
            </h2>
          </div>
          <span className="text-[11px] text-ink-muted">Latest 30 events</span>
        </div>

        {logs.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink-secondary">
            No security audit events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-alt/60 text-ink-secondary">
                  <th className="px-3 py-2 font-medium">Event</th>
                  <th className="px-3 py-2 font-medium">Resource</th>
                  <th className="px-3 py-2 font-medium">IP</th>
                  <th className="px-3 py-2 font-medium">When</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-border-subtle last:border-b-0"
                  >
                    <td className="px-3 py-2 font-mono text-[11px] text-ink">
                      {log.event_type}
                    </td>
                    <td className="px-3 py-2 text-ink-secondary">
                      {log.resource_type ? `${log.resource_type}` : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-ink-muted">
                      {log.ip_address ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-ink-muted">
                      {formatDateShort(log.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-xs text-ink-muted">Loading Settings…</div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
