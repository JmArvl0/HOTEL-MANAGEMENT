import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { authRequestBudget } from "@/lib/auth-request-budget";
import { newPasswordSchema, confirmPasswordSchema } from "@/lib/input-validation";
import{getServerSession}from"next-auth";import bcrypt from"bcryptjs";import{z}from"zod";import{authOptions}from"@/lib/auth";import{supabase}from"@/lib/supabase";
const schema=z.object({currentPassword:z.string().min(1).max(128),newPassword:newPasswordSchema,confirmPassword: confirmPasswordSchema}).refine((value)=>value.newPassword===value.confirmPassword,{message:"Please enter the same new password in both fields.",path:["confirmPassword"]});
export async function PATCH(request:Request){const session=await getServerSession(authOptions);if(!session||session.user.disabled)return publicJson({error:"Please sign in to continue."},{status:401});if(!supabase)return publicJson({error:"This service is temporarily unavailable. Please try again shortly."},{status:503});try{const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return publicJson(validationBody(parsed.error, { error:parsed.error.issues[0]?.message??"Please check the password requirements." }),{status:400});const{data:account,error}=await supabase.from("user_accounts").select("password_hash,active,auth_version,recovery_required").eq("id",session.user.id).single();if(error||!account?.active||account.recovery_required)return publicJson({error:"Account is unavailable."},{status:403});
  // Same limit as signing in, counted for this account, so a signed-in device cannot be used to guess the password.
  const budget = await authRequestBudget("login", `password-change:${session.user.id}`, request.headers);
  if (budget === "limited") return publicJson({ error: "Too many password attempts. Try again in 15 minutes." }, { status: 429 });
  if (budget !== "allowed") return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  if (!account.password_hash || !(await bcrypt.compare(parsed.data.currentPassword, account.password_hash))) {
    const message = "Current password is incorrect.";
    return publicJson({ error: message, fields: { currentPassword: message } }, { status: 400 });
  }
  const passwordHash=await bcrypt.hash(parsed.data.newPassword,12);const{data:updated,error:updateError}=await supabase.from("user_accounts").update({password_hash:passwordHash,auth_version:Number(account.auth_version??1)+1}).eq("id",session.user.id).eq("auth_version",account.auth_version??1).select("id").maybeSingle();if(updateError||!updated)throw updateError??new Error("STALE_ACCOUNT_VERSION");await supabase.from("audit_logs").insert({user_id:session.user.id,action:"change_own_password",entity_type:"user_account",entity_id:session.user.id,after_data:{changed:true}});return publicJson({ok:true});}catch{return publicJson({error:"Unable to change your password."},{status:500})}}

// A first password needs no current one, so the sign-in must be recent. These guests can only have
// signed in with an emailed code.
const CREATE_WINDOW_MS = 15 * 60_000;
const createSchema = z.object({ newPassword: newPasswordSchema, confirmPassword: confirmPasswordSchema })
  .refine(value => value.newPassword === value.confirmPassword, { message: "Please enter the same new password in both fields.", path: ["confirmPassword"] });

async function guestSession() {
  const session = await getServerSession(authOptions);
  return session && !session.user.disabled && !session.user.otpPending && session.user.id && session.user.role === "guest" ? session : null;
}

/** Tells a guest's own page whether to offer "Create password" or "Change password". */
export async function GET() {
  const session = await guestSession();
  if (!session) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  const { data } = supabase ? await supabase.from("user_accounts").select("email,password_hash").eq("id", session.user.id).maybeSingle() : { data: null };
  if (!data) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  return publicJson({ hasPassword: data.password_hash !== null, email: data.email }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const session = await guestSession();
  if (!session) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: parsed.error.issues[0]?.message ?? "Please check the password requirements." }), { status: 400 });
  if (!session.signedInAt || Date.now() - session.signedInAt > CREATE_WINDOW_MS) {
    return publicJson({ error: "Enter a new email code to create your password.", code: "CODE_REQUIRED" }, { status: 403 });
  }
  const { data, error } = await supabase.from("user_accounts").update({ password_hash: await bcrypt.hash(parsed.data.newPassword, 12) })
    .eq("id", session.user.id).eq("role", "guest").eq("active", true).is("password_hash", null).select("id").maybeSingle();
  if (error) return publicJson({ error: "We couldn't create your password. Try again.", outcome: "rejected" }, { status: 500 });
  if (!data) return publicJson({ error: "This account already has a password. Use Change password instead.", code: "PASSWORD_EXISTS" }, { status: 409 });
  await supabase.from("audit_logs").insert({ user_id: session.user.id, action: "create_own_password", entity_type: "user_account", entity_id: session.user.id, after_data: { created: true } });
  return publicJson({ ok: true });
}
