"use client";

import { useState } from "react";
import { ChevronRight, LockKeyhole, Mail, Monitor } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { useUnsavedChanges } from "@/components/ui/unsaved-changes";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime } from "@/lib/format";
import { historyValue, policyChanges, type Change, type Revision } from "@/lib/security-review";
import type { RecordItem } from "@/lib/types";

type PolicyDraft = { title: string; before: RecordItem; payload: Record<string, unknown> };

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
  const enabling = payload.loginOtpEnabled === true && !before.login_otp_enabled;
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
        setFailure(body.message ?? body.error ?? "Could not save this policy. Review the current values.");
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
  return <Modal isOpen title={"Review " + title.toLowerCase()} className="staff-task-dialog hsec-dialog"
    onClose={() => { if (!busy) dismiss(); }} showCloseButton={!busy} closeOnOverlayClick={false}
    footer={<div className="staff-task-actions">
      <button className="btn btn-secondary" disabled={busy} onClick={dismiss}>{changes.length && !reload && !(enabling && failure) ? "Back to edit" : "Close"}</button>
      {reload ? <button className="btn btn-primary" onClick={onRefresh}>Reload policy</button>
        : changes.length > 0 && <button className="btn btn-primary" disabled={busy} onClick={confirm}>
          {busy ? enabling ? "Testing connection…" : "Saving…" : "Confirm update"}</button>}
    </div>}>
    {changes.length ? <>
      <p className="hs-note">{enabling ? "Every sign-in will require an email code. Haven will check the mail connection before enabling OTP."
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


export function PolicyHistory({ item, close, refresh }: { item: RecordItem; close: () => void; refresh: () => void }) {
  const { revisions, history } = item as unknown as { revisions?: Revision[] | null; history?: Revision };
  const entries = revisions === undefined ? history ? [history] : [] : revisions;
  return <Modal isOpen title="Policy history" className="staff-task-dialog hsec-dialog" onClose={close}
    footer={<div className="staff-task-actions"><ModalCloseButton>Done</ModalCloseButton>
      {!entries && <button className="btn btn-primary" onClick={refresh}>Retry</button>}</div>}>
    {!entries ? <p role="alert">Policy history unavailable.</p> :
      !entries.length ? <p>No policy changes recorded.</p> :
      entries.map((row, index) => <details key={row.updatedAt + index} open={index === 0}>
        <summary><span><strong>{row.updatedBy}</strong>
          <small>{formatHotelDateTime(row.updatedAt)}{row.version ? " · v" + row.version : ""}</small>
        </span><ChevronRight size={17} aria-hidden /></summary>
        <p>{row.reason || "Reason unavailable"}</p>
        <Comparison name="Security configuration audit log" changes={row.changes} />
      </details>)}
  </Modal>;
}

// The server policy reader imports the database client. Keep the allowed editor
// choices checked against its exported options by the security view tests.
const options = {
  otpTtlSeconds: [180, 300, 600],
  otpResendCooldownSeconds: [30, 60, 120],
  otpMaxAttempts: [3, 5, 10],
  idleTimeoutMinutes: [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 59, 60, 120, 240, 480],
  absoluteSessionMinutes: [5, 10, 15, 30, 60, 120, 240, 480, 720, 1440],
};
const fields = {
  otpTtlSeconds: "Code lifetime", otpResendCooldownSeconds: "Resend delay", otpMaxAttempts: "Wrong attempts",
  idleTimeoutMinutes: "Idle sign-out", absoluteSessionMinutes: "Maximum session",
};

function values(row: RecordItem) {
  return {
    loginOtpEnabled: row.login_otp_enabled === true,
    otpTtlSeconds: Number(row.otp_ttl_seconds ?? 300),
    otpResendCooldownSeconds: Number(row.otp_resend_cooldown_seconds ?? 60),
    otpMaxAttempts: Number(row.otp_max_attempts ?? 5),
    cookieEnabled: row.cookie_enabled !== false,
    idleTimeoutMinutes: Number(row.idle_timeout_minutes),
    absoluteSessionMinutes: Number(row.absolute_session_minutes),
  };
}

export function PolicyStudio({ kind, item, close, refresh, saved }: {
  kind: "otp" | "sessions"; item: RecordItem; close: () => void; refresh: () => void; saved: () => void;
}) {
  // Keep the version and values that were actually reviewed together.
  const [before] = useState(item);
  const [draft, setDraft] = useState(() => values(before));
  const [reason, setReason] = useState("");
  const [reviewing, review] = useState(false);
  const [tried, validate] = useState(false);
  const session = kind === "sessions";
  const title = session ? "Session settings" : "OTP policy";
  const keys: (keyof typeof options)[] = session ? ["idleTimeoutMinutes", "absoluteSessionMinutes"]
    : ["otpTtlSeconds", "otpResendCooldownSeconds", "otpMaxAttempts"];
  const toggle = session ? "cookieEnabled" : "loginOtpEnabled";
  const label = session ? "Sign-in time limits" : "Code at every sign-in";
  const previous = values(before);
  const changed = draft[toggle] !== previous[toggle] || keys.some(key => draft[key] !== previous[key]);
  const dirty = !!(changed || reason.trim());
  useUnsavedChanges(dirty);
  const stale = item.version !== before.version;
  const error = !changed ? "Change a setting before review."
    : draft.absoluteSessionMinutes < draft.idleTimeoutMinutes ? "Maximum session must cover the idle limit."
    : reason.trim().length < 3 ? "Enter a reason using 3 to 500 characters." : "";
  if (reviewing && !stale) return <PolicyReview draft={{ before, title, payload: {
    ...draft, persistentSessionEnabled: true, reason: reason.trim(), version: before.version,
  } }} close={() => review(false)} onRefresh={refresh} saved={saved} />;

  return <Modal isOpen title={title} onClose={close} size="lg" className="staff-task-dialog hsec-dialog"
    unsaved={dirty && !stale} confirmDiscard={!stale}
    aside={<div className="hs-preview" aria-live="polite">
      <h3>{session ? <><Monitor size={18} aria-hidden />After sign-in</> : <><Mail size={18} aria-hidden />Verification email</>}</h3>
      {session ? draft.cookieEnabled ? <>
        <strong>Sign out after {historyValue("idleTimeoutMinutes", draft.idleTimeoutMinutes)} idle</strong>
        <p>Maximum session of {historyValue("absoluteSessionMinutes", draft.absoluteSessionMinutes)}.</p>
      </> : <><strong>Sign out on browser close</strong><p>“Keep me signed in” is hidden.</p></> : <>
        <strong>{draft.loginOtpEnabled ? "Code valid for " + historyValue("otpTtlSeconds", draft.otpTtlSeconds) : "No routine sign-in code"}</strong>
        <p>{draft.otpMaxAttempts} attempts · Resend after {draft.otpResendCooldownSeconds} sec</p>
      </>}
    </div>}
    footer={<div className="staff-task-actions">
      <ModalCloseButton>Cancel</ModalCloseButton>
      {stale ? <button className="btn btn-primary" onClick={refresh}>Reload policy</button> :
        <button type="submit" form="hs-policy" className="btn btn-primary">Review changes</button>}
    </div>}>
    <form id="hs-policy" noValidate onSubmit={event => {
      event.preventDefault();
      validate(true);
      if (!error && !stale) review(true);
    }}>
      <div className="hs-row"><strong>{label}</strong>
        <SlidingRail active={String(draft[toggle])} role="group" aria-label={label}>
          {[true, false].map(on => <button key={String(on)} type="button" disabled={stale} aria-pressed={draft[toggle] === on}
            onClick={() => setDraft({ ...draft, [toggle]: on })}>{on ? "On" : "Off"}</button>)}
        </SlidingRail>
      </div>
      <p>{session ? draft.cookieEnabled ? "Shorter limits may sign people out at the next check."
        : "Session limits stay on record but are paused."
        : draft.loginOtpEnabled ? "Guests and staff receive a code at every sign-in."
        : "Unverified guests still confirm their address. Password resets still use codes."}</p>
      <div className="hs-fields">{keys.map(key => <label key={key}>{fields[key]}
        <select value={draft[key]} disabled={stale} onChange={event => setDraft({ ...draft, [key]: Number(event.target.value) })}>
          {Array.from(new Set([...options[key], previous[key]])).sort((a, b) => a - b).map(n =>
            <option key={n} value={n}>{historyValue(key, n)}</option>)}
        </select>
      </label>)}</div>
      <label>Reason for change
        <textarea value={reason} rows={3} required maxLength={500} disabled={stale}
          aria-invalid={tried && reason.trim().length < 3 || undefined}
          onChange={event => setReason(event.target.value)} placeholder="Why is this change needed?" />
      </label>
      {stale ? <p role="alert">The policy changed. Reload before editing.</p> :
        tried && error && <p role="alert">{error}</p>}
      <small><LockKeyhole size={14} aria-hidden /> Changes are recorded in policy history.</small>
    </form>
  </Modal>;
}
