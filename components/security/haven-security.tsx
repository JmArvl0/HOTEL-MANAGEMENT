"use client";

import { useRef, useState } from "react";
import { Check, CircleAlert, Clock3, Fingerprint, History, KeyRound, ListRestart, LockKeyhole, MailCheck, RefreshCw, Send, ShieldCheck, Timer } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { Modal } from "@/components/ui/Modal";
import { useRecords } from "@/components/ui/use-records";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime } from "@/lib/format";
import { policyChanges, historyValue, type Change, type Revision } from "@/lib/security-review";
import type { RecordItem } from "@/lib/types";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "./security.css";

export type Notice = (message: string, tone?: "info" | "success" | "warning" | "error") => void;
type Delivery = { configured: boolean; codesConfigured: boolean; sender: string | null;
  checks: { kind: "connection" | "send"; result: "passed" | "failed" | "unknown"; at: string }[] | null };
export type PolicyDraft = { title: string; before: RecordItem; payload: Record<string, unknown> };

function Comparison({ changes, name }: { changes: Change[]; name: string }) {
  return changes.length ? <table aria-label={name} className="hs-diff">
    <thead><tr><th>Setting</th><th>Before</th><th>After</th></tr></thead>
    <tbody>{changes.map(change => <tr key={change.label}><th scope="row">{change.label}</th>
      <td>{change.from}</td><td>{change.to}</td></tr>)}</tbody>
  </table> : <p>No setting differences recorded.</p>;
}

export function PolicyReview({ draft, close, saved, onRefresh }: {
  draft: PolicyDraft; close: () => void; saved: () => void; onRefresh: () => void;
}) {
  const { before, payload, title } = draft;
  const changes = policyChanges(before, payload);
  const enabling = payload.loginOtpEnabled && !before.login_otp_enabled;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [reload, setReload] = useState(false);
  async function confirm() {
    if (busy || !changes.length) return;
    setBusy(true);
    setFailure("");
    try {
      const response = await fetchPublic("/api/admin/security-policy", { method: "PATCH",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await readResponse(response);
      if (!response.ok) {
        setReload(response.status === 409 || body.outcome === "unknown");
        setFailure(body.message ?? body.error);
        return;
      }
      saved();
      onRefresh();
    } catch {
      setFailure("Update unconfirmed. Reload the policy to check before retrying.");
      setReload(true);
    } finally { setBusy(false); }
  }
  // Enabling may have recorded a failed check even when the policy stayed unchanged.
  const dismiss = reload || (enabling && failure) ? onRefresh : close;
  return <Modal isOpen title={"Review " + title.toLowerCase()} headerVariant="plain" className="staff-task-dialog hs-review"
    onClose={() => { if (!busy) dismiss(); }} showCloseButton={!busy} closeOnOverlayClick={false}
    footer={<div className="staff-task-actions">
      <button className="btn btn-secondary" disabled={busy} onClick={dismiss}>{changes.length && !failure ? "Cancel" : "Close"}</button>
      {reload ? <button className="btn btn-primary" onClick={onRefresh}>Reload policy</button>
        : changes.length > 0 && <button className="btn btn-primary" disabled={busy} onClick={confirm}>
          {busy ? enabling ? "Testing connection…" : "Saving…" : "Confirm update"}</button>}
    </div>}>
    {changes.length ? <>
      <p className="hs-impact">{enabling ? "Every sign-in will require an email code. Haven will check the mail connection before enabling OTP."
        : payload.loginOtpEnabled !== before.login_otp_enabled ? "Routine sign-ins will skip OTP. Guests still verify unconfirmed email addresses."
        : title === "OTP policy" ? "New codes will use the updated limits for sign-in and password resets."
        : payload.cookieEnabled ? "New time limits apply when sessions are next validated. Shorter limits may sign people out."
        : "Browser-session cookies only. Keep me signed in and policy timeouts will be suspended."}</p>
      <Comparison changes={changes} name="Proposed security changes" />
      <p><strong>Reason for change</strong><br />{String(payload.reason)}</p>
    </> : <p>No changes to apply.</p>}
    {failure && <p role="alert">{failure}</p>}
  </Modal>;
}

function PolicyHistory({ items }: { items: Revision[] | null }) {
  return <section className="si-box si-body hs-ledger">
    <h2><History size={18} />Policy history</h2>
    {!items ? <p role="alert">History unavailable. Refresh the policy to try again.</p> :
      !items.length ? <p>No policy changes recorded.</p> :
      items.map((item, index) => <details key={item.updatedAt + index} open={index === 0}>
        <summary>{formatHotelDateTime(item.updatedAt)} · {item.updatedBy}{item.version ? " · v" + item.version : ""}</summary>
        <p>{item.reason || "Reason unavailable"}</p>
        <Comparison name="Security configuration audit log" changes={item.changes} />
      </details>)}
  </section>;
}

const stages = [
  { name: "Password", icon: Fingerprint },
  { name: "Email verification", icon: MailCheck },
  { name: "Session", icon: Timer },
  { name: "Protected access", icon: ShieldCheck },
];

export function SecurityConfigView({ item, saveSession, saveOtp, notify, onRecovery, refresh }: {
  item: RecordItem; saveSession: (x: RecordItem) => void; saveOtp: (x: RecordItem) => void;
  notify: Notice; onRecovery: () => void; refresh: () => void;
}) {
  const [stage, setStage] = useState(1);
  const [busy, setBusy] = useState("");
  const delivery = useRecords<Delivery>("/api/admin/email-delivery", 0);
  const mail = delivery.data;
  const panel = useRef<HTMLElement>(null);
  const connection = useRef<HTMLElement>(null);
  function jump(target: HTMLElement | null) {
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "nearest" });
  }
  async function test(action: "verify" | "send") {
    if (busy) return;
    setBusy(action);
    try {
      const response = await fetchPublic("/api/admin/email-delivery", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const body = await readResponse(response);
      if (response.ok) notify(action === "verify" ? "SMTP connection passed." : "Test email submitted. Check your inbox.", "success");
      else if (body.outcome === "unknown") notify(action === "send"
        ? "Test email unconfirmed. Check your inbox before retrying."
        : "Connection check unconfirmed. Review recent checks before retrying.", "warning");
      else notify(body.message ?? body.error ?? "Delivery check failed.", "error");
    } catch { notify("Result unavailable. Review the latest checks before retrying.", "warning"); }
    finally { setBusy(""); delivery.retry(); }
  }
  if (!item || item.idle_timeout_minutes == null || item.login_otp_enabled == null) return <div className="si-workspace hsec">
    <div className="si-box si-empty"><h3>Security configuration unavailable</h3><button className="si-button" onClick={refresh}>Retry</button></div></div>;
  const otp = item.login_otp_enabled === true, cookie = item.cookie_enabled !== false;
  const idle = historyValue("idleTimeoutMinutes", item.idle_timeout_minutes);
  const absolute = historyValue("absoluteSessionMinutes", item.absolute_session_minutes);
  const history = item as unknown as { revisions?: Revision[] | null; history?: Revision };
  const last = mail?.checks?.find(check => check.kind === "connection");
  const issue = !mail ? delivery.failed ? "Delivery status unavailable" : "" : !mail.configured ? "Email delivery is not configured"
    : !mail.codesConfigured ? "Email codes are not configured" : !mail.checks ? "Test history unavailable"
    : last?.result === "failed" ? "The last connection test failed" : mail.checks[0]?.result === "failed" ? "The last email test failed"
    : last?.result !== "passed" ? "Check the mail connection" : "";
  const state = !mail ? delivery.failed ? "Unknown" : "Checking…" : !mail.configured || !mail.codesConfigured ? "Setup needed"
    : last?.result === "passed" ? "Passed" : last?.result === "failed" ? "Failed" : mail.checks && !last ? "No result" : "Unknown";
  const steps = ["Required", otp ? "Every login" : "Unverified guests", cookie ? idle + " idle" : "Browser only", "Role permissions"];
  const facts = [
    [["Sign-in method", "Email and password"], ["Password protection", "Hashed with bcrypt"]],
    [["Login OTP", otp ? "Enabled" : "Disabled"], ["OTP validity", historyValue("otpTtlSeconds", item.otp_ttl_seconds)],
      ["Resend cooldown", historyValue("otpResendCooldownSeconds", item.otp_resend_cooldown_seconds)], ["Maximum attempts", String(item.otp_max_attempts) + " attempts"]],
    [["Cookie policy", cookie ? "Enabled" : "Disabled"], ["Keep me signed in", cookie ? "Available" : "Hidden"],
      ["Inactivity timeout", idle], ["Maximum session lifetime", absolute]],
    [["HttpOnly cookies", "Enforced"], ["Secure cookies", "Production"], ["SameSite", "Lax"], ["Access checks", "By role"]],
  ];
  const notes = [
    "Suspended accounts and accounts awaiting password setup cannot sign in.",
    otp ? "Every login requires a single-use email code." : "Guests with an unverified email address still need a code on their first sign-in.",
    cookie ? "Keep me signed in extends the session up to the maximum lifetime. The inactivity limit still applies."
      : "Browser-session cookies only. The time limits below are stored but paused.",
    "Server-enforced protections apply automatically and cannot be edited here.",
  ];
  return <section className="si-workspace hsec" aria-label="Haven Security">
    <div className="si-title"><div><small>Haven Security · System Administration</small><h1>Security configuration</h1></div>
      <div className="si-options"><button className="si-button" onClick={refresh}><RefreshCw size={15} />Refresh</button>
        <button className="si-button primary" onClick={onRecovery}><ListRestart size={16} />Recovery inbox</button></div>
    </div>
    <ModuleSummaryCards layout="workload" ariaLabel="Security summary" activeQueue={stage === 1 ? "otp" : stage === 2 ? "session" : ""}
      onSelect={value => {
        if (value === "recovery") onRecovery();
        else if (value === "mail") jump(connection.current);
        else { setStage(value === "otp" ? 1 : 2); jump(panel.current); }
      }} cards={[
        { queue: "otp", label: "Login OTP", value: otp ? "Enabled" : "Disabled", hint: steps[1], icon: KeyRound, tone: otp ? "done" : "today" },
        { queue: "session", label: "Idle limit", value: cookie ? idle : "Paused", hint: cookie ? absolute + " maximum" : "Browser session", icon: Clock3 },
        { queue: "mail", label: "Last SMTP test", value: state, hint: last ? formatHotelDateTime(last.at) : "Connection history", icon: MailCheck, tone: issue ? "attention" : undefined },
        { queue: "recovery", label: "Reset records", value: item.recoveryCount == null ? "—" : Number(item.recoveryCount), hint: item.recoveryCount == null ? "Count unavailable" : "Last 24 hours", icon: ListRestart },
      ]} />
    {issue && <div className="si-box hs-priority"><CircleAlert size={19} /><div><strong>{issue}</strong>
      <p>{otp ? "Sign-in depends on email codes." : "First-time guest verification and password resets use email."}</p></div>
      <button className="si-button" onClick={() => jump(connection.current)}>Review delivery</button></div>}
    <div className="hs-layout">
      <section className="si-box si-body hs-path" ref={panel} tabIndex={-1} aria-label="Sign-in flow">
        <h2><LockKeyhole size={18} />Sign-in flow</h2>
        <div className="hs-stages" role="group" aria-label="Sign-in stages">
          {stages.map(({ name, icon: Icon }, index) => <button type="button" key={name} onClick={() => setStage(index)}
            aria-pressed={stage === index}><Icon size={19} /><strong>{name}</strong><span>{steps[index]}</span></button>)}
        </div>
        <div className="hs-detail" aria-live="polite"><h3>{stages[stage].name}</h3><p>{notes[stage]}</p>
          <dl>{facts[stage].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </div>
        <div className="si-actions">
          <button className={"si-button" + (stage === 1 ? " primary" : "")} onClick={() => saveOtp(item)}>Manage OTP policy</button>
          <button className={"si-button" + (stage === 2 ? " primary" : "")} onClick={() => saveSession(item)}>Configure session settings</button>
        </div>
      </section>
      <section className="si-box si-body hs-mail" ref={connection} tabIndex={-1} aria-label="Email delivery">
        <h2><Send size={17} />Email delivery</h2>
        {!mail ? delivery.failed ? <p role="alert">Status unavailable. <button className="si-button" onClick={delivery.retry}>Retry</button></p>
          : <p role="status">Checking configuration…</p> : <>
          <p>{mail.configured ? mail.sender : "Sender not configured"}</p>
          <dl><div><dt>SMTP settings</dt><dd>{mail.configured ? "Configured" : "Missing"}</dd></div>
            <div><dt>Code generation</dt><dd>{mail.codesConfigured ? "Configured" : "Missing"}</dd></div></dl>
        </>}
        <div className="si-actions"><button className="si-button" disabled={!mail?.configured || !!busy} onClick={() => test("verify")}>
          {busy === "verify" ? "Testing…" : "Test connection"}</button>
          <button className="si-button" disabled={!mail?.configured || !!busy} onClick={() => test("send")}>{busy === "send" ? "Sending…" : "Send test email"}</button></div>
        <p>A connection test sends no email. Test messages go only to your signed-in address.</p>
        <h3>Recent checks</h3>
        {mail && (!mail.checks ? <p role="alert">Check history unavailable.</p> : !mail.checks.length ? <p>No tests recorded.</p> :
          <ol>{mail.checks.map((check, i) => <li key={check.at + i}><span>{check.kind === "connection" ? "Connection" : "Test email"}
            <small>{formatHotelDateTime(check.at)}</small></span><strong data-result={check.result}>
              {check.result === "passed" && <Check size={15} />}{check.result === "passed" ? check.kind === "send" ? "Submitted" : "Passed" : check.result === "failed" ? "Failed" : "Unknown"}</strong></li>)}</ol>)}
      </section>
    </div>
    <PolicyHistory items={history.revisions === undefined ? history.history ? [history.history] : [] : history.revisions} />
  </section>;
}
