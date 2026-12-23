import { publicJson } from "@/lib/server-errors";
import { otpIssuable } from "@/lib/auth-otp";
import { smtpConfigured } from "@/lib/otp-transport";
import { checkConnection } from "@/lib/security-delivery";
import { policyChanges } from "@/lib/security-review";
import { validationBody } from "@/lib/errors";
import { numericInput } from "@/lib/input-validation";
import{z}from"zod";import{guardAdmin,adminGuardFailed,adminRpcFailure}from"@/lib/admin-route";
import { ABSOLUTE_SESSION_OPTIONS,OTP_ATTEMPTS_OPTIONS,OTP_COOLDOWN_OPTIONS,OTP_TTL_OPTIONS,SECURITY_ABSOLUTE_MINUTES_MIN,SECURITY_IDLE_MINUTES_MAX,SECURITY_IDLE_MINUTES_MIN } from "@/lib/security-policy";
const schema=z.object({persistentSessionEnabled:z.boolean(),cookieEnabled:z.boolean(),idleTimeoutMinutes:numericInput(z.number().int().min(SECURITY_IDLE_MINUTES_MIN).max(SECURITY_IDLE_MINUTES_MAX)),absoluteSessionMinutes:numericInput(z.number().int().min(SECURITY_ABSOLUTE_MINUTES_MIN)).refine((value)=>ABSOLUTE_SESSION_OPTIONS.includes(value),{message:"Maximum session lifetime must be one of 5, 10, 15, 30 minutes or 1, 2, 4, 8, 12, or 24 hours."}),loginOtpEnabled:z.boolean(),otpTtlSeconds:numericInput(z.number().int()).refine((value)=>OTP_TTL_OPTIONS.includes(value),{message:"Choose a verification code validity of 3, 5 or 10 minutes."}),otpResendCooldownSeconds:numericInput(z.number().int()).refine((value)=>OTP_COOLDOWN_OPTIONS.includes(value),{message:"Choose a wait of 30, 60 or 120 seconds between verification emails."}),otpMaxAttempts:numericInput(z.number().int()).refine((value)=>OTP_ATTEMPTS_OPTIONS.includes(value),{message:"Maximum attempts must be 3, 5, or 10."}),reason:z.string().trim().min(3).max(500),version:numericInput(z.number().int().positive())}).refine((value)=>value.absoluteSessionMinutes>=value.idleTimeoutMinutes,{message:"Maximum session lifetime must not be shorter than the inactivity timeout."});
const columns="persistent_session_enabled,cookie_enabled,idle_timeout_minutes,absolute_session_minutes,login_otp_enabled,otp_ttl_seconds,otp_resend_cooldown_seconds,otp_max_attempts,version,updated_by,updated_at";
export async function GET(){
  const c=await guardAdmin();if(adminGuardFailed(c))return c;
  const{data,error}=await c.client.from("security_policies").select(columns).eq("key","default").maybeSingle();
  if(error)return publicJson({error:"Unable to read security configuration."},{status:500});
  const asOf = Date.now();
  const [recovery, logs] = await Promise.all([
    c.client.from("password_reset_logs").select("id", { count: "exact", head: true })
      .gte("created_at", new Date(asOf - 86400000).toISOString()).lte("created_at", new Date(asOf).toISOString()),
    c.client.from("audit_logs").select("created_at,user_id,before_data,after_data")
    .eq("action","security_policy_updated").eq("entity_id","default")
    .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(5),
  ]);
  const entries = logs.data ?? [];
  const ids = [...new Set(entries.map(entry => entry.user_id).filter(Boolean))];
  const people = ids.length ? await c.client.from("user_accounts").select("id,name,role").in("id", ids) : null;
  const names = new Map(people?.data?.map(person => [person.id,
    String(person.name) + " (" + (person.role === "admin" ? "System Administrator" : person.role) + ")"]));
  const revisions = entries.map(entry => {
    const before = entry.before_data ?? {};
    const after = entry.after_data ?? {};
    const changes = policyChanges(before, after);
    return { updatedAt: entry.created_at, updatedBy: names.get(entry.user_id) ?? "Unknown",
      reason: typeof after.reason === "string" ? after.reason : "Reason unavailable", version: after.version, changes };
  });
  return publicJson({ data: { ...data, asOf: new Date(asOf).toISOString(), recoveryCount: recovery.error ? null : recovery.count, history: revisions[0] ?? null, revisions: logs.error ? null : revisions } },
    { headers: { "Cache-Control": "private, no-store" } });
}
export async function PATCH(request:Request){
  const c=await guardAdmin();if(adminGuardFailed(c))return c;
  if(c.role!=="admin")return publicJson({error:"Security configuration requires System Administrator authority."},{status:403});
  const parsed=schema.safeParse(await request.json().catch(() => null));
  if(!parsed.success)return publicJson(validationBody(parsed.error, { error:parsed.error.issues[0]?.message??"Please check the highlighted sign-in and session settings." }),{status:400});
  const v=parsed.data;
  if (v.loginOtpEnabled) {
    const { data: saved, error: readError } = await c.client.from("security_policies")
      .select("version,login_otp_enabled").eq("key", "default").single();
    if (readError || !saved) return publicJson({ error: "Cannot confirm the current policy. Refresh and retry." }, { status: 503 });
    if (saved.version !== v.version) return publicJson({ error: "Security configuration changed. Refresh and try again." }, { status: 409 });
    // Verify only on the off-to-on transition. A mail outage must not block other edits or turning OTP off.
    if (!saved.login_otp_enabled) {
      if (!otpIssuable().ok || !smtpConfigured()) return publicJson({ error: "Configure email and code delivery before enabling login OTP." }, { status: 422 });
      const test = await checkConnection(c);
      if (!test.ok) return publicJson({ error: test.message + " Login OTP was not enabled." }, { status: 422 });
    }
  }
  const{data,error}=await c.client.rpc("admin_update_security_policy",{p_persistent_session_enabled:v.persistentSessionEnabled,p_idle_timeout_minutes:v.idleTimeoutMinutes,p_absolute_session_minutes:v.absoluteSessionMinutes,p_login_otp_enabled:v.loginOtpEnabled,p_otp_ttl_seconds:v.otpTtlSeconds,p_otp_resend_cooldown_seconds:v.otpResendCooldownSeconds,p_otp_max_attempts:v.otpMaxAttempts,p_cookie_enabled:v.cookieEnabled,p_reason:v.reason,p_expected_version:v.version,p_actor_user_id:c.actorId});
  if(error){
    if(error.message.includes("SECURITY_ADMIN_ONLY"))return publicJson({error:"Security configuration requires System Administrator authority."},{status:403});
    if(error.message.includes("POLICY_STALE"))return publicJson({error:"Security configuration changed since you opened it. Refresh and try again."},{status:409});
    return adminRpcFailure(error,"Unable to update security configuration.");
  }
  return publicJson({data});
}
