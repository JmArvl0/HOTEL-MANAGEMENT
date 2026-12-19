import { after } from "next/server";
import { buildPasswordChangedEmail, buildPrivilegedResetEmail } from "@/lib/otp-email";
import { sendAccountEmail } from "@/lib/otp-transport";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { newPasswordSchema, confirmPasswordSchema } from "@/lib/input-validation";
import { createHash } from "node:crypto";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { supabase } from "@/lib/supabase";

const schema = z.object({
  password: newPasswordSchema,
  confirmPassword: confirmPasswordSchema,
}).refine((v) => v.password === v.confirmPassword, { message: "Please enter the same password in both fields.", path: ["confirmPassword"] });

/** Set a new password from a one-time recovery link. The RPC logs every completion. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!supabase) return publicJson({ error: "Recovery is unavailable." }, { status: 503 });
  const p = schema.safeParse(await request.json().catch(() => null));
  if (!p.success) return publicJson(validationBody(p.error, { error: p.error.issues[0]?.message ?? "Please check the password requirements." }), { status: 400 });
  const hash = createHash("sha256").update((await params).token).digest("hex");

  // The RPC still locks and rechecks the token before consuming it.
  const client = supabase;
  const { data: token, error: lookupError } = await client.from("account_recovery_tokens")
    .select("id").eq("token_hash", hash).is("guest_reset_version", null)
    .is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (lookupError) return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 503 });
  if (!token) return expired();

  const { data: userId, error } = await client.rpc("complete_account_recovery", {
    p_token_hash: hash, p_password_hash: await bcrypt.hash(p.data.password, 12),
    p_ip_address: request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ?? null,
    p_user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
  });
  if (error) {
    if (error.message.includes("RECOVERY_ACCOUNT_INACTIVE"))
      return publicJson({ error: "This account needs administrator assistance before it can be activated." }, { status: 403 });
    await client.from("password_reset_logs").update({ status: "failed" }).eq("token_id", token.id).neq("status", "completed");
    return expired();
  }

  const changedAt = new Date();
  after(async () => {
    try {
      const { data: account, error } = await client.from("user_accounts")
        .select("email,role").eq("id", userId).maybeSingle();
      if (error || !account?.email) {
        console.error("Password change notification account lookup failed");
        return;
      }

      const deliveries = [sendAccountEmail({ to: account.email, message: buildPasswordChangedEmail() })];
      if (["owner", "admin", "manager"].includes(account.role)) {
        const { data: recipients, error } = await client.from("user_accounts")
          .select("email").in("role", ["owner", "admin"]).eq("active", true)
          .eq("account_status", "active").neq("id", userId);
        if (error) console.error("Password reset alert recipient lookup failed");
        const message = buildPrivilegedResetEmail(account.email, account.role, changedAt);
        for (const recipient of recipients ?? []) {
          deliveries.push(sendAccountEmail({ to: recipient.email, message }));
        }
      }
      const results = await Promise.all(deliveries);
      if (results.some(result => !result.ok)) console.error("Password change notification failed");
    } catch {
      console.error("Password change notification failed");
    }
  });
  return publicJson({ ok: true });
}

function expired() {
  return publicJson({ error: "This recovery link is invalid or expired." }, { status: 409 });
}
