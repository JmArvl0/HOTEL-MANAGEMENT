import { Cloud, Database, Globe, HardDrive, Layers, Mail, Server, WalletCards, type LucideIcon } from "lucide-react";
import { formatHotelDateTime } from "@/lib/format";
import type { SystemHealth } from "@/lib/system-health";

export const labels = { critical: "Critical", attention: "Attention", unknown: "Unknown", healthy: "Healthy" };
export type State = keyof typeof labels;
export type Service = {
  key: string; name: string; icon: LucideIcon; state: State; status: string; summary: string; impact: string;
  facts: [string, string][]; events?: RegExp;
};
const rank = Object.keys(labels);

export function services(data: SystemHealth): Service[] {
  const { db, migrations: m, storage, deployment: release, application: app, email, gateway } = data;
  const build = release?.buildStatus ?? "unknown";
  const mail = email?.connection;
  // Use the same rolling day as the audit summary. Old checks remain dated evidence only.
  const testAge = mail ? Date.parse(db.checkedAt) - Date.parse(mail.at) : NaN;
  const recent = testAge >= 0 && testAge <= 86400000;
  const smtp = !email ? "Unknown" : email.status === "not_configured" ? "Not configured" :
    mail?.result === "failed" ? "Test failed" : mail?.result === "passed" && recent ? "Test passed" : "Unverified";
  const bucket = storage?.status ?? "unknown";
  const configured = gateway?.xenditConfigured;
  const versionState = m.status;
  const compared = versionState !== "unknown";
  const items: Service[] = [
    { key: "database", name: "Database", icon: Database, state: db.live ? "healthy" : "critical",
      status: db.live ? "Connected" : "Unreachable",
      summary: db.live ? "Booking data is reachable" : "Bookings may be unavailable",
      impact: db.live ? "The booking policy query responded. Timings reflect this check only." : "Reservations and staff updates may be unavailable. Check connectivity before repeating a write.",
      facts: [["Engine", "Postgres"], ["Query time", db.latencyMs == null ? "Unavailable" : db.latencyMs + " ms"],
        ["Pending approvals", String(data.activity.pendingApprovals ?? "Unknown")], ["Audit events · 24h", String(data.activity.auditEvents24h ?? "Unknown")]] },
    { key: "email", name: "Email delivery", icon: Mail,
      state: !email ? "unknown" : smtp === "Test passed" ? "healthy" : smtp === "Unverified" ? "unknown" : "attention",
      status: smtp, events: /^smtp_|security_policy_updated/,
      summary: smtp === "Test passed" ? "Mail server responded" : smtp === "Test failed" || smtp === "Not configured"
        ? "Sign-in codes may be delayed" : "Connection not verified",
      impact: "Sign-in codes, guest reminders and recovery use email. A passing test counts for 24 hours and cannot confirm inbox delivery.",
      facts: [["SMTP", !email ? "Unknown" : email.status === "configured" ? "Configured" : "Not configured"],
        ["Last connection test", mail ? mail.result + " · " + formatHotelDateTime(mail.at, data.zone) : email?.historyUnavailable ? "Unavailable" : "No recent result"]] },
    { key: "migrations", name: "Migrations", icon: Layers, state: !compared ? "unknown" : versionState === "in_sync" ? "healthy" : "attention",
      status: !compared ? "Unverified" : versionState === "in_sync" ? "In sync" : "Differences",
      summary: !compared ? "Comparison unavailable" : versionState === "in_sync" ? "Database versions match" : "Database versions differ",
      impact: compared ? "Compare version IDs in both directions before planning any database changes." : "Both the live ledger and local files are needed to verify differences.",
      facts: [["Applied", String(m.appliedCount ?? "Unknown")], ["Local files", String(m.localCount ?? "Unknown")],
        ["Pending", compared ? String(m.pending?.length ?? 0) : "Unknown"], ["Remote only", compared ? String(m.remoteOnly?.length ?? 0) : "Unknown"]] },
    { key: "deployment", name: "Deployment", icon: Cloud,
      state: build === "ready" ? "healthy" : build === "error" || build === "canceled" ? "attention" : "unknown",
      status: build === "unknown" ? "Unverified" : build[0].toUpperCase() + build.slice(1),
      summary: build === "unknown" ? "Latest build not verified" : "Latest project build",
      impact: "The newest project build can belong to a different branch from the version serving this page.",
      facts: [["Serving now", [release?.environment, release?.branch, release?.commit].filter(Boolean).join(" · ") || "Unknown"],
        ["Deployment ID", release?.deploymentId ?? "Unknown"], ["Latest project build", [release?.latestBranch, release?.latestCommit, build].filter(Boolean).join(" · ")]] },
    { key: "storage", name: "Room photos", icon: HardDrive, state: bucket === "operational" ? "healthy" : bucket === "unavailable" ? "attention" : "unknown",
      status: bucket === "operational" ? "Available" : bucket === "unknown" ? "Unknown" : "Unavailable",
      summary: bucket === "operational" ? "Photo list is accessible" : bucket === "unknown" ? "Storage not verified" : "Photos may not load",
      impact: "A failed storage check can affect room photos in the guest booking flow.",
      facts: [["Bucket", "room-photos"], ["Check", "List access only"]] },
    { key: "gateway", name: "Xendit sandbox", icon: WalletCards, state: configured == null ? "unknown" : configured ? "healthy" : data.payments?.depositMethod === "xendit" ? "attention" : "unknown",
      status: configured == null ? "Unknown" : configured ? "Test mode" : "Not configured", events: /payment_destination|deposit_method/,
      summary: data.payments?.depositMethod === "off" ? "Online payments are off" : configured == null ? "Checkout not verified"
        : configured ? "Test checkout configured" : "Test checkout unavailable",
      impact: "Test checkout configuration only. This check does not contact the payment provider or process a payment.",
      facts: [["Checkout", data.payments?.status ?? "Unknown"], ["Webhook", "/api/webhooks/xendit"]] },
    { key: "application", name: "Application", icon: Server, state: !app || app.environment === "Unknown" ? "unknown" : "healthy",
      summary: app && app.environment !== "Unknown" ? "Application is running" : "Environment not verified",
      status: app?.environment ?? "Unknown", impact: "Use the running version when reporting an issue to support.",
      facts: [["Version", app?.version ?? "Unknown"], ["Commit", app?.commit ?? "Unknown"]] },
    { key: "domain", name: "Public domain", icon: Globe, state: "unknown", status: "Not monitored",
      summary: "Website availability is unknown",
      impact: "Public website reachability is not measured. No outage can be inferred from this check.",
      facts: [["Domain feed", "Not connected"]] },
  ];
  return items.sort((a,b) => rank.indexOf(a.state) - rank.indexOf(b.state));
}

export function diagnostic(data: SystemHealth, service: Service, stale: boolean) {
  return ["Haven Pulse · " + service.name, (stale ? "Previous result · " : "") + service.status, "Checked " + data.db.checkedAt,
    ...service.facts.map(([label,value]) => label + " · " + value)].join("\n");
}
