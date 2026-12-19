import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { newPasswordSchema, confirmPasswordSchema } from "@/lib/input-validation";
import { sendAccountEmail } from "@/lib/otp-transport";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";
import { guestResetCookie } from "@/lib/guest-password-reset";

const schema = z.object({
  challengeId: z.string().uuid(),
  password: newPasswordSchema,
  confirmPassword: confirmPasswordSchema,
}).refine(v => v.password === v.confirmPassword, { message: "Please enter the same password in both fields." });

function expired() {
  return publicJson({ error: "This recovery link is invalid or expired." }, { status: 409 });
}

export async function POST(request: NextRequest) {
  if (!supabase) return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 503 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson({ error: parsed.error.issues[0].message }, { status: 400 });

  const proof = request.cookies.get(guestResetCookie.name)?.value;
  if (!proof || !/^[a-f0-9]{64}$/.test(proof)) return expired();
  const hash = createHash("sha256").update(proof).digest("hex");
  // Avoid expensive password hashing for unauthenticated requests. The RPC
  // locks and rechecks the grant and the current account before committing.
  const { data: token, error: lookupError } = await supabase.from("account_recovery_tokens")
    .select("id").eq("token_hash", hash).not("guest_reset_version", "is", null)
    .is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (lookupError) return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 503 });
  if (!token) return expired();

  const { data: email, error } = await supabase.rpc("complete_guest_password_reset", {
    p_token_hash: hash, p_challenge_id: parsed.data.challengeId,
    p_password_hash: await bcrypt.hash(parsed.data.password, 12),
  });
  if (error?.message.includes("GUEST_RESET_INVALID")) return expired();
  if (error || typeof email !== "string") return publicJson({ error: "Password reset is temporarily unavailable." }, { status: 503 });

  after(async () => {
    const subject = "Your HAVEN password was changed";
    const text = "Your guest account password was changed. If you did not make this change, contact the hotel Front Desk immediately.";
    const sent = await sendAccountEmail({ to: email, message: { subject, text, html: `<p>${text}</p>` } });
    if (!sent.ok) console.error("Guest password change notification failed");
  });
  const response = publicJson({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set({ ...guestResetCookie, value: "", maxAge: 0 });
  return response;
}
