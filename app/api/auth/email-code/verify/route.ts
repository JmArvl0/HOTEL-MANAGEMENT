import { cookies } from "next/headers";
import { z } from "zod";
import { otpCodeVerifier } from "@/lib/auth-otp";
import { OTP_CODE_PATTERN } from "@/lib/otp-email";
import { setFullSessionCookie } from "@/lib/otp-flow";
import { getSecurityPolicy } from "@/lib/security-policy";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

const schema = z.object({ challengeId: z.string().uuid(), code: z.string().trim().regex(OTP_CODE_PATTERN) });

/** A correct code signs in that email's guest account. The database refuses every other role. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson({ error: "Enter the 6-digit code." }, { status: 400 });
  const verifier = otpCodeVerifier(parsed.data.challengeId, parsed.data.code);
  if (!supabase || !verifier) return publicJson({ error: "We couldn't check the code. Try again.", outcome: "rejected" }, { status: 503 });

  const policy = await getSecurityPolicy();
  const { data, error } = await supabase.rpc("guest_login_code_verify", {
    p_challenge_id: parsed.data.challengeId, p_code_verifier: verifier, p_max_attempts: policy.otpMaxAttempts,
  });
  if (error || !data) return publicJson({ error: "We couldn't check the code. Try again.", outcome: "rejected" }, { status: 503 });
  const result = data as { error?: string; userId: string; email: string; name: string; authVersion: number | null };
  if (result.error === "OTP_INCORRECT") return publicJson({ error: "The verification code is incorrect.", code: "CODE_INCORRECT" }, { status: 401 });
  if (result.error === "OTP_EXPIRED") return publicJson({ error: "This verification code has expired. Request a new code.", code: "CODE_SPENT" }, { status: 401 });
  if (result.error) return publicJson({ error: "This code no longer works. Request a new code.", code: "CODE_SPENT" }, { status: 403 });

  await setFullSessionCookie(await cookies(), {
    id: result.userId, email: result.email, name: result.name, role: "guest",
    authVersion: result.authVersion ?? 1, persistent: false, policy,
  });
  return publicJson({ ok: true });
}
