import { randomUUID } from "node:crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { generateOtpCode, otpCodeVerifier, otpIssuable } from "@/lib/auth-otp";
import { authRequestBudget } from "@/lib/auth-request-budget";
import { bookingDetailsSchemaFor } from "@/lib/booking";
import { invalidBookingInput } from "@/lib/booking-validation";
import { buildBookingOtpEmail } from "@/lib/otp-email";
import { sendAccountEmail, smtpConfigured } from "@/lib/otp-transport";
import { getSecurityPolicy, otpTtlMinutes } from "@/lib/security-policy";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

const unavailable = () => publicJson({ error: "Verification email is unavailable right now.", outcome: "rejected" }, { status: 503 });

/**
 * Email a code to a guest who is booking without signing in. The full guest form is checked
 * first, so a code is never spent on details that can't be held. The response is the same
 * whether or not the email has an account.
 */
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (session && !session.user.disabled && !session.user.otpPending) {
    // Signed in from another tab: the hold route already accepts this guest.
    if (session.user.role === "guest") return publicJson({ verified: true });
    return publicJson({ error: "Please sign in with a guest account to continue." }, { status: 403 });
  }
  if (!supabase || otpIssuable().ok !== true || !smtpConfigured()) return unavailable();
  const input: unknown = await request.json().catch(() => null);
  const parsed = bookingDetailsSchemaFor(input).safeParse(input);
  if (!parsed.success) return invalidBookingInput(parsed.error, "Check your guest details.");
  const email = parsed.data.email.toLowerCase();

  const budget = await authRequestBudget("booking", email, request.headers);
  if (budget === "unavailable") return unavailable();
  if (budget === "limited") return publicJson({ error: "Too many codes requested. Try again in an hour, or contact Front Desk." }, { status: 429 });

  const policy = await getSecurityPolicy();
  const challengeId = randomUUID();
  const code = generateOtpCode();
  const { data, error } = await supabase.rpc("guest_email_code_issue", {
    p_purpose: "booking", p_email: email, p_challenge_id: challengeId, p_code_verifier: otpCodeVerifier(challengeId, code),
    p_ttl_seconds: policy.otpTtlSeconds, p_cooldown_seconds: policy.otpResendCooldownSeconds,
  });
  if (error || !data) {
    if (error?.message.includes("OTP_RESEND_COOLDOWN")) return publicJson({ error: "Please wait before requesting a new code." }, { status: 429 });
    if (error?.message.includes("OTP_RATE_LIMITED")) return publicJson({ error: "Too many codes requested. Try again in an hour, or contact Front Desk." }, { status: 429 });
    return unavailable();
  }

  const sent = await sendAccountEmail({ to: email, message: buildBookingOtpEmail({ code, ttlMinutes: otpTtlMinutes(policy) }) });
  if (!sent.ok) {
    // Nobody received this code, so don't make the guest wait out its cooldown.
    await supabase.from("auth_otp_challenges").update({ invalidated_at: new Date().toISOString() }).eq("id", challengeId);
    return publicJson({ error: "We couldn't send the code. Check your email address and try again.", outcome: "rejected" }, { status: 503 });
  }
  const issued = data as { expiresAt: string; resendAvailableAt: string };
  return publicJson({ challengeId, expiresAt: issued.expiresAt, resendAvailableAt: issued.resendAvailableAt });
}
