import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { bcryptPassword } from "@/lib/input-validation";
import { createHash } from "node:crypto";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { supabase } from "@/lib/supabase";

const schema = z.object({
  password: bcryptPassword(12),
  confirmPassword: z.string().min(12).max(128),
}).refine((v) => v.password === v.confirmPassword, { message: "Please enter the same password in both fields.", path: ["confirmPassword"] });

/** Set a new password from a one-time recovery link. The RPC logs every completion. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!supabase) return publicJson({ error: "Recovery is unavailable." }, { status: 503 });
  const p = schema.safeParse(await request.json().catch(() => null));
  if (!p.success) return publicJson(validationBody(p.error, { error: p.error.issues[0]?.message ?? "Please check the password requirements." }), { status: 400 });
  const hash = createHash("sha256").update((await params).token).digest("hex");

  const { error } = await supabase.rpc("complete_account_recovery", {
    p_token_hash: hash, p_password_hash: await bcrypt.hash(p.data.password, 12),
    p_ip_address: request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ?? null,
    p_user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
  });
  if (error) {
    if (error.message.includes("RECOVERY_ACCOUNT_INACTIVE"))
      return publicJson({ error: "This account needs administrator assistance before it can be activated." }, { status: 403 });
    const { data: tok } = await supabase.from("account_recovery_tokens").select("id").eq("token_hash", hash).maybeSingle();
    const tokenId = (tok as { id: string } | null)?.id;
    if (tokenId) await supabase.from("password_reset_logs").update({ status: "failed" }).eq("token_id", tokenId).neq("status", "completed");
    return publicJson({ error: "This recovery link is invalid or expired." }, { status: 409 });
  }
  return publicJson({ ok: true });
}
