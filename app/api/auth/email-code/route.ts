import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { generateOtpCode, otpCodeVerifier, otpIssuable } from "@/lib/auth-otp";
import { authRequestBudget } from "@/lib/auth-request-budget";
import { buildGuestLoginOtpEmail } from "@/lib/otp-email";
import { sendAccountEmail, smtpConfigured } from "@/lib/otp-transport";
import { getSecurityPolicy, otpTtlMinutes } from "@/lib/security-policy";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(200) });
const unavailable = () => publicJson({ error: "Verification email is unavailable right now.", outcome: "rejected" }, { status: 503 });
const limited = () => publicJson({ error: "Too many codes requested. Try again in an hour, or sign in with your password." }, { status: 429 });

/**
 * Email a sign-in code to a guest. Every address gets a challenge and the same answer; the account
 * is looked up and the email is sent only after the response, so neither the body nor the timing
 * shows whether the address has an account or belongs to staff.
 */
export async function POST(request: Request) {
  if (!supabase || otpIssuable().ok !== true || !smtpConfigured()) return unavailable();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson({ error: "Please enter a valid email address." }, { status: 400 });
  const { email } = parsed.data;

  const budget = await authRequestBudget("guest_login", email, request.headers);
  if (budget === "unavailable") return unavailable();
  if (budget === "limited") return limited();

  const policy = await getSecurityPolicy();
  const challengeId = randomUUID();
  const code = generateOtpCode();
  const { data, error } = await supabase.rpc("guest_email_code_issue", {
    p_purpose: "guest_login", p_email: email, p_challenge_id: challengeId, p_code_verifier: otpCodeVerifier(challengeId, code),
    p_ttl_seconds: policy.otpTtlSeconds, p_cooldown_seconds: policy.otpResendCooldownSeconds,
  });
  if (error || !data) {
    if (error?.message.includes("OTP_RESEND_COOLDOWN")) return publicJson({ error: "Please wait before requesting a new code." }, { status: 429 });
    if (error?.message.includes("OTP_RATE_LIMITED")) return limited();
    return unavailable();
  }

  const db = supabase;
  after(async () => {
    const { data: account } = await db.from("user_accounts").select("email,role,active,recovery_required").eq("email", email).maybeSingle();
    if (account?.role !== "guest" || !account.active || account.recovery_required) return;
    const sent = await sendAccountEmail({ to: account.email, message: buildGuestLoginOtpEmail({ code, ttlMinutes: otpTtlMinutes(policy) }) });
    // Nobody received this code, so don't make the guest wait out its cooldown.
    if (!sent.ok) await db.from("auth_otp_challenges").update({ invalidated_at: new Date().toISOString() }).eq("id", challengeId);
  });
  const issued = data as { expiresAt: string; resendAvailableAt: string };
  return publicJson({ challengeId, expiresAt: issued.expiresAt, resendAvailableAt: issued.resendAvailableAt });
}
