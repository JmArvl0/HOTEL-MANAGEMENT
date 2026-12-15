import { guestResetCookie } from "@/lib/guest-password-reset";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";
import { supabase } from "@/lib/supabase";
import { getSecurityPolicy } from "@/lib/security-policy";
import { otpCodeVerifier } from "@/lib/auth-otp";
import { OTP_CODE_PATTERN, buildRecoveryLinkEmail } from "@/lib/otp-email";
import { sendAccountEmail } from "@/lib/otp-transport";

const schema = z.object({
  challengeId: z.string().trim().uuid("Verification session not found."),
  code: z.string().trim().regex(OTP_CODE_PATTERN, "Enter the 6-digit code."),
});

// Check the reset code before disclosing which recovery path applies.
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Enter the 6-digit code." }), { status: 400 });
  if (!supabase) return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 503 });

  const policy = await getSecurityPolicy();
  const verifier = otpCodeVerifier(parsed.data.challengeId, parsed.data.code);
  if (!verifier) return publicJson({ error: "Enter the 6-digit code." }, { status: 400 });

  const { data, error } = await supabase.rpc("auth_otp_verify_for_purpose", {
    p_purpose: "password_reset",
    p_challenge_id: parsed.data.challengeId, p_code_verifier: verifier, p_max_attempts: policy.otpMaxAttempts,
  });
  const failure = (data as { error?: string } | null)?.error;
  if (error || !data || failure) {
    return publicJson({ error: "That code could not be verified. Check the code or request a new one." }, { status: 400 });
  }

  const { data: attempt } = await supabase.from("password_reset_logs")
    .select("id,user_id,token_id,email,status").eq("challenge_id", parsed.data.challengeId)
    .eq("status", "requested").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const row = attempt as { id: string; user_id: string | null; token_id: string | null; email: string } | null;
  if (!row?.user_id || row.user_id !== data.userId) return publicJson({ error: "Reset request not found. Request a new code." }, { status: 404 });

  const { data: account, error: accountError } = await supabase.from("user_accounts")
    .select("role,active,account_status,recovery_required,auth_version")
    .eq("id", row.user_id).eq("email", row.email).maybeSingle();
  if (accountError) return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 503 });
  if (!account || !account.active || account.account_status !== "active")
    return publicJson({ error: "This account needs administrator assistance before it can be activated." }, { status: 403 });

  if (account.role === "guest") {
    if (account.recovery_required || !row.token_id)
      return publicJson({ error: "This account needs administrator assistance before it can be activated." }, { status: 403 });
    const proof = randomBytes(32).toString("hex");
    const rotated = await supabase.from("account_recovery_tokens").update({
      token_hash: createHash("sha256").update(proof).digest("hex"),
      guest_reset_version: account.auth_version,
      expires_at: new Date(Date.now() + guestResetCookie.maxAge * 1000).toISOString(),
    }).eq("id", row.token_id).eq("user_id", row.user_id).is("created_by", null)
      .is("used_at", null).gt("expires_at", new Date().toISOString()).select("id").single();
    if (rotated.error || !rotated.data) return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 503 });
    const verified = await supabase.from("password_reset_logs")
      .update({ otp_verified: true, status: "otp_verified" }).eq("id", row.id)
      .eq("token_id", row.token_id).eq("status", "requested").select("id").single();
    if (verified.error || !verified.data) return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 503 });
    const response = publicJson({ ok: true, next: "password" }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set({ ...guestResetCookie, value: proof });
    return response;
  }

  // Only local development and tests may derive an emailed link from the request.
  const production = process.env.NODE_ENV === "production";
  const base = process.env.NEXTAUTH_URL?.trim() || (production ? "" : request.url);
  const resetUrl = URL.parse(base);
  if (!resetUrl || (resetUrl.protocol !== "https:" && (production || resetUrl.protocol !== "http:")))
    return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 503 });

  // Staff finish through a separately emailed one-time link.
  if (row.token_id) await supabase.from("account_recovery_tokens").delete().eq("id", row.token_id);
  const rawToken = randomBytes(32).toString("hex");
  const { data: tokenRow, error: tokenError } = await supabase.from("account_recovery_tokens")
    .insert({ user_id: row.user_id, token_hash: createHash("sha256").update(rawToken).digest("hex"), created_by: null, expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() })
    .select("id").maybeSingle();
  if (tokenError || !tokenRow) return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 500 });

  const link = `${resetUrl.origin}/recover/${rawToken}`;
  const sent = await sendAccountEmail({ to: row.email, message: buildRecoveryLinkEmail({ link }) });
  if (!sent.ok) {
    await supabase.from("account_recovery_tokens").delete().eq("id", tokenRow.id);
    await supabase.from("password_reset_logs").update({ status: "failed" }).eq("id", row.id);
    return publicJson({ error: "We couldn't send the reset link right now. Please try again shortly or contact Front Desk." }, { status: 503 });
  }

  await supabase.from("password_reset_logs").update({ token_id: tokenRow.id, otp_verified: true, status: "otp_verified" }).eq("id", row.id);
  return publicJson({ ok: true });
}
