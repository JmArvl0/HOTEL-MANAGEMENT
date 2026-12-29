"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, BriefcaseBusiness, ChevronRight, CircleAlert, CircleCheck, CircleHelp,
  Fingerprint, History, KeyRound, LockKeyhole, Mail, Pencil, Plug, RefreshCw, Send, ShieldCheck, Timer, UserRound,
} from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { useRecords } from "@/components/ui/use-records";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime } from "@/lib/format";
import { historyValue } from "@/lib/security-review";
import type { RecordItem } from "@/lib/types";
import { PolicyHistory, PolicyStudio } from "./security-studio";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "./security.css";

export type Notice = (message: string, tone?: "info" | "success" | "warning" | "error") => void;
type Check = { kind: "connection" | "send"; result: "passed" | "failed" | "unknown"; at: string };
type Delivery = { configured: boolean; codesConfigured: boolean; sender: string | null; checks: Check[] | null };
type Dialog = "otp" | "sessions" | "mail" | "send" | "history";
type Signal = "ok" | "warning" | "unknown";

// Keep the same 24-hour evidence window as System Health. A fresh handshake
// confirms server connectivity only, never delivery to a user's inbox.
function useDeliveryState(mail: Delivery | undefined, failed: boolean) {
  const connection = mail?.checks?.find(check => check.kind === "connection");
  const [now, setNow] = useState(() => Date.now());
  const at = Date.parse(connection?.at ?? "");
  const expiry = at + 86400000;
  useEffect(() => {
    if (!Number.isFinite(expiry)) return;
    const left = expiry - Date.now();
    if (left > 0 && left <= 86400000) {
      const timer = window.setTimeout(() => setNow(Date.now()), left + 1);
      return () => window.clearTimeout(timer);
    }
  }, [expiry]);
  const latest = mail?.checks?.[0];
  const problem = !mail ? failed ? "Email status unavailable" : "Checking email delivery…"
    : !mail.configured ? "Mail server not configured"
    : !mail.codesConfigured ? "Code generation not configured"
    : !mail.checks ? "Check history unavailable"
    : connection?.result === "failed" ? "Email connection failed"
    : latest?.kind === "send" && latest.result === "failed" ? "Test email failed"
    : latest?.kind === "send" && latest.result === "unknown" ? "Test email unconfirmed"
    : connection?.result !== "passed" ? "Check the mail connection"
    : expiry <= now ? "Connection check expired" : "";
  const signal: Signal = !problem ? "ok" :
    !mail || (mail.configured && mail.codesConfigured && connection?.result !== "failed" && latest?.result !== "failed") ? "unknown" : "warning";
  return { title: problem || "Email connection passed", signal, stamp: problem.startsWith("Test email") ? latest?.at : connection?.at };
}

function Envelope({ signal }: { signal: Signal }) {
  return <svg aria-hidden="true" viewBox="0 0 112 96" fill="none" className="hs-envelope" data-signal={signal}>
    <path d="M4 66H24M9 78H23M13 55H19" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
    <rect x="26" y="29" width="68" height="50" rx="7" fill="var(--si-paper)" stroke="currentColor" strokeWidth="2.3"/>
    <path d="M29 76L51 55M91 76L69 55" stroke="currentColor" strokeWidth="2"/>
    <path d="M28 32L55 57Q60 62 65 57L92 32" stroke="currentColor" strokeWidth="2.4"/>
    <circle cx="88" cy="27" r="17" fill="currentColor" stroke="var(--si-paper)" strokeWidth="3"/>
    <path d={signal === "ok" ? "M80 28L86 33L95 22" : signal === "warning" ? "M88 19V28M88 34V34.3" : "M88 19V28L94 30"}
      stroke="var(--si-paper)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

function Facts({ items }: { items: string[][] }) {
  return <dl className="hs-facts">{items.map(([title, value]) =>
    <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}</dl>;
}

function Checks({ checks }: { checks: Check[] | null }) {
  if (!checks) return <p role="alert">Check history unavailable.</p>;
  if (!checks.length) return <p>No checks recorded.</p>;
  return <ol className="hs-checks">{checks.map(({ kind, result, at }, index) => {
    const send = kind === "send", Icon = send ? Send : Plug;
    const Mark = result === "passed" ? CircleCheck : result === "failed" ? CircleAlert : CircleHelp;
    return <li key={at + index}>
      <Icon size={17} aria-hidden /><div><strong>{send ? "Test email" : "Connection"}</strong>
        <time dateTime={at}>{formatHotelDateTime(at)}</time></div>
      <span data-result={result}><Mark size={15} aria-hidden />
        {result === "passed" ? send ? "Submitted" : "Passed" : result === "failed" ? "Failed" : "Unconfirmed"}</span>
    </li>;
  })}</ol>;
}

const stages = [
  { name: "Credentials", Icon: Fingerprint }, { name: "Email code", Icon: KeyRound },
  { name: "Session", Icon: Timer }, { name: "Protected access", Icon: ShieldCheck },
];

function Journey({ item, open, delivery }: {
  item: RecordItem; open: (dialog: Dialog) => void; delivery: ReturnType<typeof useDeliveryState>;
}) {
  const [stage, choose] = useState(1);
  const [staff, setStaff] = useState(false);
  const otp = item.login_otp_enabled === true, cookie = item.cookie_enabled !== false;
  const idle = historyValue("idleTimeoutMinutes", item.idle_timeout_minutes);
  const maximum = historyValue("absoluteSessionMinutes", item.absolute_session_minutes);
  const lifetime = historyValue("otpTtlSeconds", item.otp_ttl_seconds);
  const skip = staff && !otp;
  const { signal, title } = delivery;
  const problem = signal !== "ok" && !skip;
  const steps = ["Required", skip ? "Skipped" : problem ? "Check email" : "Required", cookie ? idle + " idle" : "Paused", "By role"];
  const { Icon } = stages[stage];
  const facts = [
    [["Sign-in method", "Email and password"], ["Password protection", "Hashed with bcrypt"]],
    [["Login OTP", otp ? "Enabled" : "Disabled"], ["Code lifetime", lifetime],
      ["Resend delay", historyValue("otpResendCooldownSeconds", item.otp_resend_cooldown_seconds)],
      ["Wrong attempts", String(item.otp_max_attempts) + " attempts"]],
    [["Cookie policy", cookie ? "Enabled" : "Disabled"], ["Keep me signed in", cookie ? "Available" : "Hidden"],
      ["Idle sign-out", idle], ["Maximum session", maximum]],
    [["HttpOnly cookies", "Enforced"], ["Secure cookies", "Production"], ["SameSite", "Lax"], ["Access checks", "By role"]],
  ];
  const notes = [
    "Suspended accounts and users awaiting password setup cannot sign in.",
    otp ? "Guests and staff need a single-use email code at every sign-in." : "Guests with an unverified email address still need a code on first sign-in.",
    cookie ? "“Keep me signed in” extends a session up to the maximum. The idle limit still applies."
      : "Closing the browser ends the session. Time limits are stored but paused.",
    "Haven checks permission on the server. These protections are always active.",
  ];
  const preview = [
    [staff ? "Staff account" : "New guest account", "Sign in with your email and password."],
    skip ? ["No sign-in code", "Continue with your staff account."] :
      [problem ? signal === "warning" ? "Codes may be delayed" : "Delivery unverified" : "Check your email",
        problem ? title : "Use your code within " + lifetime + "."],
    [cookie ? "Your session starts" : "Browser session", cookie ? "Sign-out after " + idle + " of inactivity." : "Close your browser to sign out."],
    [staff ? "Staff workspace" : "Guest portal", "Access depends on your role."],
  ];
  return <section className="si-box hs-journey" aria-label="Sign-in journey">
    <header className="si-heading">
      <h2>Sign-in journey</h2>
      <SlidingRail active={String(staff)} role="group" aria-label="Preview sign-in as">
        <button type="button" aria-pressed={!staff} onClick={() => setStaff(false)}><UserRound size={16} aria-hidden />New guest</button>
        <button type="button" aria-pressed={staff} onClick={() => setStaff(true)}><BriefcaseBusiness size={16} aria-hidden />Staff</button>
      </SlidingRail>
    </header>
    <div className="hs-trail" role="group" aria-label="Sign-in stages">{stages.map(({ name, Icon: Step }, index) =>
      <button type="button" key={name} aria-label={name + " " + steps[index]} aria-pressed={stage === index} onClick={() => choose(index)}
        data-issue={index === 1 && problem || undefined}>
        <span><Step size={24} aria-hidden />{index === 1 && problem && <CircleAlert size={19} aria-hidden />}</span>
        <strong>{name}</strong><small>{steps[index]}</small>
      </button>)}</div>
    <div className="hs-stage" aria-live="polite">
      <div className="hs-example">
        <div className="hs-window">
          <div className="hs-browser"><span/><span/><span/><LockKeyhole size={13} aria-hidden />Haven</div>
          <div className="hs-screen">
            {stage === 1 && !skip ? <Envelope signal={signal} /> : <Icon size={36} aria-hidden />}
            <h3>{preview[stage][0]}</h3><p>{preview[stage][1]}</p>
            {stage === 1 && !skip && <div className="hs-digits" aria-hidden>{Array.from({ length: 6 }, (_, i) => <span key={i}>•</span>)}</div>}
          </div>
        </div>
      </div>
      <div className="hs-panel">
        <div className="si-heading"><h3>{stages[stage].name}</h3><small>{stage + 1} of 4</small></div>
        <p>{notes[stage]}</p><Facts items={facts[stage]} />
        {stage === 1 && <div className="si-actions">
          <button type="button" className="si-button" onClick={() => open("mail")}><Mail size={16} aria-hidden />Email delivery</button>
          <button type="button" className="si-button primary" onClick={() => open("otp")}><Pencil size={16} aria-hidden />Edit OTP</button>
        </div>}
        {stage === 2 && <div className="si-actions"><button type="button" className="si-button primary" onClick={() => open("sessions")}>
          <Pencil size={16} aria-hidden />Edit sessions</button></div>}
      </div>
    </div>
    <div className="si-heading">
      <button type="button" className="si-link" disabled={!stage} onClick={() => choose(stage - 1)}><ArrowLeft size={16} aria-hidden />Previous</button>
      <button type="button" className="si-button" onClick={() => choose((stage + 1) % stages.length)}>
        {stage === stages.length - 1 ? "Start again" : "Next"}<ArrowRight size={16} aria-hidden /></button>
    </div>
  </section>;
}

export function SecurityConfigView({ item, notify, onRecovery, refresh }: {
  item: RecordItem; notify: Notice; onRecovery: () => void; refresh: () => void;
}) {
  const [dialog, open] = useState<Dialog>();
  const [busy, setBusy] = useState<"verify" | "send">();
  const sending = useRef(false);
  const delivery = useRecords<Delivery>("/api/admin/email-delivery", 0);
  const mail = delivery.data;
  const state = useDeliveryState(mail, delivery.failed);
  const close = () => open(undefined);
  const reload = () => { close(); refresh(); };
  async function test(action: "verify" | "send") {
    if (sending.current || !mail?.configured) return;
    sending.current = true;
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
    finally {
      setBusy(undefined);
      sending.current = false;
      delivery.retry();
      if (action === "send") open("mail");
    }
  }
  if (!item || item.idle_timeout_minutes == null || item.login_otp_enabled == null || item.version == null)
    return <div className="si-workspace hsec"><div className="si-box si-empty">
      <h3>Security configuration unavailable</h3><button className="si-button" onClick={refresh}>Retry</button>
    </div></div>;
  const checkButton = <button type="button" className="si-button primary" disabled={!mail?.configured || !!busy} onClick={() => test("verify")}>
    <Plug size={16} aria-hidden />{busy === "verify" ? "Checking…" : "Test connection"}</button>;
  const issue = state.signal === "warning";
  const impact = item.login_otp_enabled ? "Guests and staff may miss sign-in codes." : "Verification and password resets may be delayed.";
  return <section className="si-workspace hsec" aria-label="Security configuration">
    <div className="si-title">
      <div className="hs-policy-state"><ShieldCheck size={16} aria-hidden />Policy in effect <span>v{item.version}</span></div>
      <div className="si-options">
        <button type="button" className="si-link" onClick={refresh} disabled={!!busy}><RefreshCw size={16} aria-hidden />Refresh</button>
        <button type="button" className="si-button" onClick={() => open("history")}><History size={16} aria-hidden />Policy history</button>
        <button type="button" className="si-button" onClick={onRecovery} aria-label="Password reset audit" aria-describedby="hs-count">
          <KeyRound size={16} aria-hidden />Password reset audit
          <span id="hs-count" className="hs-count">{item.recoveryCount == null ? "Count unavailable" : item.recoveryCount + " in 24 h"}</span>
        </button>
      </div>
    </div>
    <Journey item={item} open={open} delivery={state} />
    <section className="si-box hs-delivery" aria-label="Email diagnostics">
      <Envelope signal={state.signal} />
      <div><h2>{state.title}</h2>
        {state.stamp && <small>{formatHotelDateTime(state.stamp)} · SMTP</small>}
        <p>{issue ? impact : state.signal === "ok" ? "A connection check cannot confirm inbox delivery." : "Sign-in codes and resets use email."}</p>
      </div>
      <div className="si-options">
        <button type="button" className="si-button" onClick={() => open("mail")}>Details<ChevronRight size={16} aria-hidden /></button>
        {delivery.failed || mail?.checks === null ? <button type="button" className="si-button primary" onClick={delivery.retry}>Retry</button> : checkButton}
      </div>
    </section>
    {(dialog === "otp" || dialog === "sessions") && <PolicyStudio kind={dialog} item={item} close={close}
      refresh={reload} saved={() => notify("Security policy updated and audited.", "success")} />}
    {dialog === "history" && <PolicyHistory item={item} close={close} refresh={reload} />}
    {dialog === "mail" && <Modal isOpen title="Email delivery" className="staff-task-dialog hsec-dialog"
      onClose={close} footer={<div className="staff-task-actions"><ModalCloseButton>Done</ModalCloseButton></div>}>
      <div className="hs-mailbox">
        {mail ? <>
          <Facts items={[["Sender", mail.sender || "Not configured"], ["SMTP", mail.configured ? "Configured" : "Missing"],
            ["Code generation", mail.codesConfigured ? "Configured" : "Missing"]]} />
          <div className="hs-buttons">{checkButton}
            <button type="button" className="si-button" disabled={!mail.configured || !!busy} onClick={() => open("send")}>
              <Send size={16} aria-hidden />Send test email</button>
          </div>
          <p>Connection checks send no email. A submitted message may still miss the inbox.</p>
          <h3>Recent checks</h3><Checks checks={mail.checks} />
          {!mail.checks && <button type="button" className="btn btn-soft" onClick={delivery.retry}>Retry</button>}
        </> : delivery.failed ? <><p role="alert">Email status unavailable.</p><button className="btn btn-soft" onClick={delivery.retry}>Retry</button></> :
          <p role="status">Checking email delivery…</p>}
      </div>
    </Modal>}
    {dialog === "send" && <Modal isOpen title="Send a test email?" size="sm" className="staff-task-dialog hsec-dialog"
      onClose={() => { if (!busy) open("mail"); }} showCloseButton={!busy} closeOnOverlayClick={false} closeOnEscape={!busy}
      footer={<div className="staff-task-actions">
        <ModalCloseButton disabled={!!busy}>Cancel</ModalCloseButton>
        <button className="btn btn-primary" disabled={!!busy || !mail?.configured} onClick={() => test("send")}>
          {busy ? "Submitting…" : "Send test"}</button>
      </div>}>
      <p>Haven will send a test only to your signed-in administrator address.</p>
    </Modal>}
  </section>;
}
