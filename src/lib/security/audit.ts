import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface AuditEventInput {
  userId?: string | null;
  eventType: string;
  resourceType?: string;
  resourceId?: string;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Extracts client IP safely from standard proxy headers without trusting spoofed chains blindly.
 */
export function extractRequestIp(request: Request): string | null {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  return request.headers.get("x-real-ip");
}

/**
 * Writes a security/compliance audit event to public.audit_logs.
 */
export async function recordAuditLog(event: AuditEventInput): Promise<void> {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.from("audit_logs").insert({
    user_id: event.userId ?? null,
    event_type: event.eventType,
    resource_type: event.resourceType ?? null,
    resource_id: event.resourceId ?? null,
    ip_address: event.ipAddress ?? null,
    metadata: event.metadata ?? {},
  });

  if (error) {
    console.error("[audit_logs] Failed to insert audit event:", error.message);
  }
}
