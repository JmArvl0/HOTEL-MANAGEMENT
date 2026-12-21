import type { MailCheck } from "./system-health";
import type { AdminContext } from "./admin-route";
import { verifySmtpConnection } from "./otp-transport";

export async function checkConnection(context: AdminContext) {
  const result = await verifySmtpConnection();
  const { error } = await context.client.from("audit_logs").insert({
    user_id: context.actorId, action: "smtp_connection_tested", entity_type: "service_configuration",
    entity_id: "smtp", after_data: { ok: result.ok, reason: result.ok ? null : result.reason },
  });
  if (error) return { ok: false as const, reason: "audit", message: "The connection check could not be recorded. Try again." };
  return result;
}

export async function recentMailChecks(db: AdminContext["client"]): Promise<MailCheck[] | null> {
  const { data, error } = await db.from("audit_logs").select("created_at,action,after_data")
    .in("action", ["smtp_connection_tested", "smtp_test_email_sent"])
    .eq("entity_id", "smtp").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(8);
  const checks: MailCheck[] = (data ?? []).map(row => {
    const ok = (row.after_data as { ok?: unknown } | null)?.ok;
    return { at: row.created_at, kind: row.action === "smtp_connection_tested" ? "connection" : "send",
      result: ok === true ? "passed" : ok === false ? "failed" : "unknown" };
  });
  return error ? null : checks;
}
