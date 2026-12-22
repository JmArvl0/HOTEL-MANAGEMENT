import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";

import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { guardAdmin, adminGuardFailed } from "@/lib/admin-route";
import { checkConnection, recentMailChecks } from "@/lib/security-delivery";
import { otpIssuable } from "@/lib/auth-otp";
import { sendTestEmail, smtpConfigured, smtpSender } from "@/lib/otp-transport";

export async function GET() {
  const c = await guardAdmin();
  if (adminGuardFailed(c)) return c;
  const configured = smtpConfigured();
  const checks = await recentMailChecks(c.client);
  // A historical handshake cannot prove delivery with today's configuration.
  return publicJson({ data: { configured, sender: configured ? smtpSender() : null,
    codesConfigured: otpIssuable().ok, checks } }, { headers: { "Cache-Control": "private, no-store" } });
}

const testSchema = z.object({ action: z.enum(["verify", "send"]) });

/**
 * Authorized delivery check. "verify" performs the SMTP handshake only.
 * "send" delivers a real test message — always to the requesting
 * administrator's own session email, never to a client-supplied address.
 * Both outcomes are audited without secrets or message content.
 */
export async function POST(request: Request) {
  const c = await guardAdmin();
  if (adminGuardFailed(c)) return c;
  const parsed = testSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Choose verify or send." }), { status: 400 });

  if (parsed.data.action === "verify") {
    const result = await checkConnection(c);
    if (!result.ok) return publicJson({ error: result.message, outcome: "rejected" }, { status: result.reason === "unconfigured" ? 400 : 502 });
    return publicJson({ ok: true });
  }

  const session = await getServerSession(authOptions);
  const address = session?.user.email?.trim();
  if (!address) return publicJson({ error: "Your signed-in account needs an email address before you can send a test email." }, { status: 400 });
  const result = await sendTestEmail({ to: address });
  // Probe content carries no code by construction (see buildTestEmail), so a
  // test message can never complete a challenge.
  const { error } = await c.client.from("audit_logs").insert({
    user_id: c.actorId, action: "smtp_test_email_sent", entity_type: "service_configuration",
    entity_id: "smtp", after_data: { ok: result.ok },
  });
  if (error) return publicJson({ error: "Test email outcome could not be logged. Check your inbox before retrying." }, { status: 503 });
  if (!result.ok) return publicJson({ error: result.message }, { status: result.reason === "unconfigured" ? 400 : 502 });
  return publicJson({ ok: true });
}
