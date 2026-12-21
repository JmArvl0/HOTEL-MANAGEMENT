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
