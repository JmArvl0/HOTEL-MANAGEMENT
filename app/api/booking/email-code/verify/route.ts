import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { getServerSession } from "next-auth";
import { cookies } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { otpCodeVerifier } from "@/lib/auth-otp";
import { guestDetailsSchema } from "@/lib/booking";
import { validationBody } from "@/lib/errors";
import { OTP_CODE_PATTERN, buildPasswordRemovedEmail } from "@/lib/otp-email";
import { sendAccountEmail } from "@/lib/otp-transport";
import { setFullSessionCookie } from "@/lib/otp-flow";
import { getSecurityPolicy } from "@/lib/security-policy";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

const schema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().trim().regex(OTP_CODE_PATTERN, "Enter the 6-digit code."),
  firstName: guestDetailsSchema.shape.firstName,
  lastName: guestDetailsSchema.shape.lastName,
  mobile: guestDetailsSchema.shape.mobile,
});

const failures: Record<string, { status: number; error: string; code: string }> = {
  OTP_INCORRECT: { status: 401, error: "The verification code is incorrect.", code: "CODE_INCORRECT" },
  OTP_EXPIRED: { status: 401, error: "This verification code has expired. Request a new code.", code: "CODE_SPENT" },
  BOOKING_ACCOUNT_NOT_GUEST: { status: 403, error: "This email can't be used for guest bookings. Use a different email.", code: "EMAIL_REFUSED" },
  BOOKING_ACCOUNT_UNAVAILABLE: { status: 403, error: "This account is unavailable. Contact Front Desk for help with your booking.", code: "EMAIL_REFUSED" },
};
const spent = { status: 403, error: "This code no longer works. Request a new code.", code: "CODE_SPENT" };

/**
 * A correct code proves the guest owns the email. The database then finds or creates that
 * email's guest account in the same transaction, and only then is a session issued. The room
 * hold itself still goes through /api/booking/holds like every signed-in booking.
 */
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (session && !session.user.disabled && !session.user.otpPending && session.user.role !== "guest") {
    return publicJson({ error: "Please sign in with a guest account to continue." }, { status: 403 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Enter the 6-digit code." }), { status: 400 });
  const { challengeId, code, firstName, lastName, mobile } = parsed.data;
  const verifier = otpCodeVerifier(challengeId, code);
  if (!supabase || !verifier) return publicJson({ error: "We couldn't check the code. Try again.", outcome: "rejected" }, { status: 503 });

  const policy = await getSecurityPolicy();
  const { data, error } = await supabase.rpc("booking_email_code_verify", {
    p_challenge_id: challengeId, p_code_verifier: verifier, p_max_attempts: policy.otpMaxAttempts,
    p_first_name: firstName, p_last_name: lastName, p_phone: mobile,
    // A new account has no usable password: this one is 256 random bits, never shown or kept.
    // Nothing can guess it, so a cheap hash is enough and wrong codes stay cheap to refuse.
    // The guest can choose their own through Forgot password.
    p_password_hash: await bcrypt.hash(randomBytes(32).toString("hex"), 4),
  });
  if (error || !data) return publicJson({ error: "We couldn't check the code. Try again.", outcome: "rejected" }, { status: 503 });
  const result = data as { error?: string; userId: string; email: string; name: string; authVersion: number | null; passwordRemoved?: boolean };
  if (result.error) {
    const failure = failures[result.error] ?? spent;
    return publicJson({ error: failure.error, code: failure.code }, { status: failure.status });
  }

  await setFullSessionCookie(await cookies(), {
    id: result.userId, email: result.email, name: result.name, role: "guest",
    authVersion: result.authVersion ?? 1, persistent: false, policy,
  });
  if (result.passwordRemoved) after(() => sendAccountEmail({ to: result.email, message: buildPasswordRemovedEmail() }));
  return publicJson({ ok: true });
}
