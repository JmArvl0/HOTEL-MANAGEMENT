import { resetAuditResponse } from "@/lib/reset-audit";
import { accessResponse } from "@/lib/access-data";
import { governanceResponse } from "@/lib/governance-data";
import { activityResponse, adminActions } from "@/lib/activity-data";
import { recentMailChecks } from "@/lib/security-delivery";
import { GENERATION_COOLDOWN_MS } from "@/lib/analytics/cooldown";
import { emailConfigured } from "@/lib/email";
import { logServerError, publicJson } from "@/lib/server-errors";

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { guardAdmin,adminGuardFailed } from "@/lib/admin-route";
import { ROLE_CAPABILITIES } from "@/lib/admin";
import { guestDepositsEnabled } from "@/lib/online-checkout";
import { automationRunStatus, deploymentBuildStatus, compareMigrations, type SystemHealth } from "@/lib/system-health";
import { xenditConfigured } from "@/lib/xendit";
import { readAllRows } from "@/lib/read-all-rows";
import { countAccountReviews } from "@/lib/admin-overview";

export async function GET(request:Request){const context=await guardAdmin();if(adminGuardFailed(context))return context;const section=new URL(request.url).searchParams.get("section")??"overview";const db=context.client;
 if (section === "users") return accessResponse(request, db, "admin");
 if (section === "reports") return governanceResponse(request, db);
 if(section==="rooms"){const{data,error}=await db.from("rooms").select("id,number,floor,type,wing,administrative_designation,administratively_active,configuration_version,status,housekeeping,created_at,updated_at").order("number");if(error)throw error;return publicJson({data});}
 if(section==="room_types"){const{data,error}=await db.from("room_types").select("id,name,description,max_guests,beds,size_sqm,amenities,base_rate,active,version,created_at,updated_at").order("name");if(error)throw error;return publicJson({data});}
 if(section==="policy"){const{data,error}=await db.from("hotel_operational_policies").select("*").eq("key","default").single();if(error)throw error;return publicJson({data});}
 if(section==="roles")return publicJson({data:ROLE_CAPABILITIES});
 if(section==="password_resets")return resetAuditResponse(request,db);
 if(section==="system")return publicJson({data:await systemHealth(db)}, { headers: { "Cache-Control": "private, no-store" } });
 if (section === "audit" || section === "security") return activityResponse(request, db, "admin", section);
 const asOf = new Date().toISOString();
 const since = new Date(Date.parse(asOf) - 86400000).toISOString();
 try {
  const [accounts, types, rooms, tokens, failures, audit] = await Promise.all([
   readAllRows(() => db.from("user_accounts").select("role,active,account_status,recovery_required")),
   readAllRows(() => db.from("room_types").select("active")),
   readAllRows(() => db.from("rooms").select("administratively_active")),
   db.from("account_recovery_tokens").select("id",{count:"exact",head:true}).is("used_at",null).gt("expires_at",asOf),
   db.from("audit_logs").select("id",{count:"exact",head:true}).in("action",["auth_login_failed","otp_verification_failed"]).gte("created_at",since).lte("created_at",asOf),
   db.from("audit_logs").select("id,action,entity_type,created_at").or(adminActions).lte("created_at",asOf).order("created_at",{ascending:false}).limit(section==="overview"?8:100),
  ]);
  if (tokens.error || failures.error || tokens.count == null || failures.count == null) throw tokens.error ?? failures.error ?? new Error("Missing account counts");
  if (audit.error && section !== "overview") throw audit.error;
  const roleCounts = Object.fromEntries(Object.keys(ROLE_CAPABILITIES).map(role => [role, accounts.filter(user=>user.role===role).length]));
  const metrics = {
   activeUsers: accounts.filter(x=>x.active).length, inactiveUsers: accounts.filter(x=>!x.active).length,
   staffAccounts: accounts.filter(x=>x.role!=="guest").length, guestAccounts: accounts.filter(x=>x.role==="guest").length,
   ...countAccountReviews(accounts), failedAuthEvents24h: failures.count, activeRecoveryTokens: tokens.count,
   roomTypes: types.length, inactiveRoomTypes: types.filter(x=>!x.active).length,
   inactiveRooms: rooms.filter(x=>!x.administratively_active).length,
  };
  return publicJson({data:{asOf, metrics, roleCounts, recentAudit:audit.data??[], auditUnavailable:!!audit.error}}, {headers:{"Cache-Control":"private, no-store"}});
 } catch (error) {
  logServerError("admin.overview", error);
  return publicJson({error:"Administrative counts could not be verified. Refresh to try again."}, {status:503});
 }
}

// System Health section: DB live/latency probe, recent activity counters, and
// local-vs-remote migration comparison (read via admin_read_migration_ledger,
// service-role only). Every probe is independent — a dead DB still returns a
// payload with db.live=false instead of a 500.
type AdminDbClient=Awaited<ReturnType<typeof guardAdmin>> extends infer C?C extends{client:infer T}?T:never:never;
async function systemHealth(db:AdminDbClient):Promise<SystemHealth>{
 const checkedAt=new Date().toISOString();const started=Date.now();
 let live=true,latencyMs:number|null=null,dbError:string|undefined;
 try {
   const { error } = await db.from("hotel_operational_policies").select("key").limit(1);
   if (error) throw error;
   latencyMs = Date.now() - started;
 } catch (error) {
   live = false;
   dbError = "This service is temporarily unavailable. Please try again shortly.";
   logServerError("admin.database-health", error);
 }
  const asOf = Date.now();
  const since = new Date(asOf - 86400000).toISOString();
  const local = await readdir(path.join(process.cwd(), "supabase", "migrations"))
    .then(files => files.filter(file => file.endsWith(".sql")).sort().reverse().map(file => {
      const match = file.match(/^(\d+)_(.*)\.sql$/);
      return { version: match?.[1] ?? file, name: match?.[2] ?? file, appliedAt: null };
    })).catch(() => null);
  // An unavailable source is not a successful query with no rows.
  async function probe<T extends { error: unknown }>(query: () => PromiseLike<T>): Promise<T | null> {
    if (!live) return null;
    try {
      const result = await query();
      return result.error ? null : result;
    } catch { return null; }
  }
  const [recent, approvals, ledger, reminder, model, completed, photo, config, mail, deploy] = await Promise.all([
    probe(() => db.from("audit_logs").select("id", { count: "exact", head: true }).gte("created_at", since)),
    probe(() => db.from("manager_approval_requests").select("id", { count: "exact", head: true }).eq("status", "pending")),
    probe(() => db.rpc("admin_read_migration_ledger")),
    probe(() => db.rpc("pulse_last_reminder")),
    probe(() => db.from("analytics_model_runs").select("generated_at,status").order("generated_at", { ascending: false }).limit(1).maybeSingle()),
    probe(() => db.from("analytics_model_runs").select("generated_at").eq("status","completed").order("generated_at",{ascending:false}).limit(1).maybeSingle()),
    probe(() => db.storage.from("room-photos").list("", { limit: 1 })),
    probe(() => db.from("hotel_operational_policies").select("hotel_timezone,deposit_method,version,updated_at").eq("key","default").maybeSingle()),
    live ? recentMailChecks(db).catch(() => null) : null,
    deploymentFacts(),
  ]);
  let zone = config?.data?.hotel_timezone || undefined;
  try { if (zone) new Intl.DateTimeFormat("en", { timeZone: zone }); }
  catch { zone = undefined; }
  const latest = reminder?.data?.[0];
  const generated = completed?.data?.generated_at;
  const cooldown = generated ? Date.parse(generated) + GENERATION_COOLDOWN_MS : 0;
  function schedule(hour: number, minute: number) {
    const time = new Date(asOf);
    time.setUTCHours(hour, minute, 0, 0);
    if (time.getTime() < asOf) time.setUTCDate(time.getUTCDate() + 1);
    return zone ? new Intl.DateTimeFormat("en-PH", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(time) + " · " + zone : undefined;
  }
  const automations: SystemHealth["automations"] = [
    { name: "Guest reminders", schedule: "Daily 01:05 UTC", localSchedule: schedule(1,5),
      lastRun: latest?.changed_at ?? null, lastRunLabel: "Latest delivery attempt",
      lastStatus: automationRunStatus(latest?.state), unavailable: !reminder },
    { name: "Analytics generation", schedule: "Daily 18:35 UTC", localSchedule: schedule(18,35),
      lastRun: model?.data?.generated_at ?? null, lastRunLabel: "Last run", lastStatus: automationRunStatus(model?.data?.status),
      unavailable: !model, cooldownUntil: cooldown > asOf ? new Date(cooldown).toISOString() : null },
  ];
  const storage: SystemHealth["storage"] = { status: !live ? "unknown" : photo ? "operational" : "unavailable" };
  const applied = Array.isArray(ledger?.data) ? ledger.data.map((row: {version:unknown;name:unknown;applied_at?:unknown;approximate?:unknown}) => ({
    version: String(row.version), name: String(row.name), appliedAt: typeof row.applied_at === "string" ? row.applied_at : null, approximate: row.approximate === true,
  })) : null;
  const migrations = compareMigrations(local, applied);
  // Application facts from safe local sources only — Unknown when unavailable.
  const nodeEnv=process.env.NODE_ENV;
  const environment=nodeEnv==="production"?"Production":nodeEnv==="development"?"Development":"Unknown";
  let appVersion="Unknown";
  try{const pkg=JSON.parse(await readFile(path.join(process.cwd(),"package.json"),"utf8")) as {version?:unknown};if(typeof pkg.version==="string"&&pkg.version)appVersion=pkg.version}catch{appVersion="Unknown"}
  const commit=process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0,7)??null;
  const email: SystemHealth["email"] = {
    status: emailConfigured() ? "configured" : "not_configured",
    connection: mail?.find(check => check.kind === "connection") ?? null, historyUnavailable: !mail,
  };
  const gateway = { xenditConfigured: xenditConfigured() };
  let payments: SystemHealth["payments"];
  if (live) {
    try {
      const policy = config?.data;
      if (policy) {
        const { data: latest } = await db.from("audit_logs").select("created_at,user_id")
          .eq("entity_type", "hotel_payment_destination").order("created_at", { ascending: false }).limit(1).maybeSingle();
        let configuredBy: string | null = null;
        if (latest?.user_id) {
          const { data: actor } = await db.from("user_accounts").select("name,role").eq("id", latest.user_id).maybeSingle();
          if (actor) configuredBy = `${actor.name ?? "Unknown"} (${actor.role === "admin" ? "System Administrator" : actor.role})`;
        }
        const enabled = guestDepositsEnabled(policy.deposit_method);
        payments = {
          status: enabled && gateway.xenditConfigured ? "Active" : "Inactive",
          configuredBy,
          lastUpdated: latest?.created_at ?? null,
          depositMethod: enabled ? "xendit" : "off",
          version: policy.version,
        };
      }
    } catch {
      payments = undefined;
    }
  }
  // Recent audit rows for the Audit Trail tab. Safe columns only, capped —
  // payloads and secrets are never selected. Actors resolve through one
  // batched user lookup (same pattern as the payment destination above).
  let recentProbes: SystemHealth["recentProbes"] = null;
  if (live) {
    try {
      const { data: probes, error: probeError } = await db.from("audit_logs").select("action,entity_type,created_at,user_id").order("created_at", { ascending: false }).limit(10);
      if (probeError || !probes) throw new Error();
      const rows = probes;
      const actorIds = [...new Set(rows.map((row) => String((row as { user_id?: unknown }).user_id ?? "")).filter(Boolean))];
      const actors = new Map<string, string>();
      if (actorIds.length) {
        const { data: people } = await db.from("user_accounts").select("id,name,role").in("id", actorIds);
        for (const person of (people ?? []) as { id: unknown; name: unknown; role: unknown }[]) {
          actors.set(String(person.id), `${String(person.name ?? "Unknown")} (${person.role === "admin" ? "System Administrator" : String(person.role ?? "unknown")})`);
        }
      }
      recentProbes = rows.map((row: { action: unknown; entity_type: unknown; created_at: unknown; user_id?: unknown }) => ({ action: String(row.action ?? "—"), entity: String(row.entity_type ?? "—"), at: String(row.created_at ?? ""), actor: typeof row.user_id === "string" && row.user_id ? (actors.get(row.user_id) ?? "Unknown") : null }));
    } catch { recentProbes = null; }
  }
  return { db: { live, latencyMs, checkedAt, error: dbError }, zone,
    activity: { lastAuditAt: recentProbes?.[0]?.at ?? null, auditEvents24h: recent?.count ?? null, pendingApprovals: approvals?.count ?? null },
    migrations, application: { environment, version: appVersion, commit }, storage, email, automations,
    gateway, recentProbes, deployment: deploy, domain: { status: "not_connected" }, payments };
}

/**
 * Deployment facts, two tiers — the card never reports a bare "Unknown" again.
 *
 * Tier 1 ("environment") needs no configuration: Vercel injects the running
 * deployment's own identifiers into the function, so the environment, short
 * commit, branch and deployment id reported here are the ones actually serving
 * this request. Public identifiers only.
 *
 * Tier 2 ("api") asks the Vercel API for the newest deployment's readyState when
 * VERCEL_TOKEN is configured. That is the only real "did the last build succeed"
 * signal — a broken latest build is invisible to tier 1. A missing token is not
 * an error and produces no user-facing failure: the card just reports tier 1.
 * Any API or parse failure leaves buildStatus "unknown" rather than guessing.
 */
async function deploymentFacts():Promise<NonNullable<SystemHealth["deployment"]>>{
 const sha=process.env.VERCEL_GIT_COMMIT_SHA??process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA??"";
 const facts:NonNullable<SystemHealth["deployment"]>={
  provider:"Vercel",
  environment:process.env.VERCEL_ENV??null,
  commit:sha?sha.slice(0,7):null,
  branch:process.env.VERCEL_GIT_COMMIT_REF??null,
  deploymentId:process.env.VERCEL_DEPLOYMENT_ID??null,
  buildStatus:"unknown",
  source:process.env.VERCEL_ENV?"environment":"none",
 };
 const token=process.env.VERCEL_TOKEN?.trim();
 const projectId=process.env.VERCEL_PROJECT_ID?.trim()||"prj_zaDNKEZdklMfWPtWVAqddQIT5Amk";
 const teamId=process.env.VERCEL_TEAM_ID?.trim()||"team_Nm9HqLXb3cZzz7b4xx3abgnT";
 if(!token)return facts;
 try{
  const response=await fetch(`https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(projectId)}&teamId=${encodeURIComponent(teamId)}&limit=1`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:AbortSignal.timeout(4000)});
  if(!response.ok)return facts;
  const body=await response.json() as {deployments?:{readyState?:unknown;url?:unknown;meta?:{githubCommitRef?:unknown;githubCommitSha?:unknown}}[]};
  const newest=body.deployments?.[0];
  const mapped=deploymentBuildStatus(newest?.readyState);
  if(mapped==="unknown")return facts;
  return{...facts,buildStatus:mapped,source:"api",latestBranch:typeof newest?.meta?.githubCommitRef==="string"?newest.meta.githubCommitRef:null,
    latestCommit:typeof newest?.meta?.githubCommitSha==="string"?newest.meta.githubCommitSha.slice(0,7):null};
 }catch{return facts}
}
