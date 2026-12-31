"use client";

import { useRef, useState, type FormEvent } from "react";
import { ChevronDown, LockKeyhole, TriangleAlert } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime } from "@/lib/format";
import { guestFlagBadges } from "@/lib/guest-directory";
import type { GuestOperationalFlag, ReservationDnrFlag } from "@/lib/guest-flags";
import { hotelRequest } from "./hotel-operations-client";
import css from "./guest-flags.module.css";

type FlagType = GuestOperationalFlag["flagType"];
export type Exception = ReservationDnrFlag["overrides"][number];
export const purposes = { check_in: "Check-in", booking: "Booking confirmation" };
export const flagLabel = (kind: FlagType) => guestFlagBadges.find(item => item.type === kind)!.label;
export const expiryLabel = (date: string | null) => date ? "Until " + formatHotelDateTime(date) + " PHT" : "No expiry";

type Change =
  | { kind: "add"; inHouse: boolean }
  | { kind: "revoke"; flag: GuestOperationalFlag }
  | { kind: "approve"; flag: ReservationDnrFlag; choices: Exception["purpose"][] }
  | { kind: "withdraw"; item: Exception };

const titles = { add: "Add flag", revoke: "Revoke flag", approve: "Add exception", withdraw: "Revoke exception" };
const confirmLabels = { add: "Save flag", revoke: "Confirm revoke", approve: "Approve exception", withdraw: "Confirm revoke" };

export function ManagementNote({ note }: { note: string }) {
  return <details className={css.privateNote}>
    <summary><LockKeyhole aria-hidden size={16} />Management note<ChevronDown aria-hidden size={16} /></summary>
    <p>{note}</p>
  </details>;
}

function TextField({ label, value, onChange, hint, optional, max = 500 }: {
  label: string; value: string; onChange: (value: string) => void; hint?: string; optional?: boolean; max?: number;
}) {
  const invalid = value.length > 0 && value.trim().length < 3;
  return <label className={css.field}>
    <span>{label}{optional && " (optional)"}</span>
    <textarea aria-label={label} rows={2} maxLength={max} minLength={3} required={!optional}
      value={value} onChange={event => onChange(event.target.value)} aria-invalid={invalid} />
    {invalid ? <small className={css.error}>Enter at least three characters.</small> : hint && <small>{hint}</small>}
  </label>;
}

// The reservation and flag version are captured at the start of this review.
// Never apply an old draft to the next guest or to a refreshed restriction.
export function FlagChange({ change, subject, url, close, saved }: {
  change: Change; subject: string; url: string; close: () => void; saved: (message: string, flagId?: string) => void;
}) {
  const [type, setType] = useState<FlagType>(change.kind === "revoke" ? change.flag.flagType : "vip");
  const [instruction, setInstruction] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [purpose, setPurpose] = useState<Exception["purpose"]>(change.kind === "approve" ? change.choices[0] : "check_in");
  const [expiry, setExpiry] = useState("");
  const [review, setReview] = useState(false);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const summary = useRef<HTMLDivElement>(null);
  const adding = change.kind === "add";
  const removing = change.kind === "revoke" || change.kind === "withdraw";
  const restricted = type === "do_not_rent" || type === "security_alert";
  const expires = expiry ? new Date(expiry + "+08:00") : null;
  const badExpiry = !!expires && !(expires.getTime() > now);
  const valid = reason.trim().length >= 3 && !badExpiry
    && (change.kind !== "approve" || (expires && change.choices.includes(purpose)))
    && (!adding || ((!instruction || instruction.trim().length >= 3)
      && (!note || note.trim().length >= 3) && (type !== "do_not_rent" || note.trim().length >= 3)));
  const subjectLabel = change.kind === "withdraw" ? purposes[change.item.purpose] + " exception"
    : change.kind === "approve" ? "Do Not Rent" : flagLabel(type);

  function step(next: boolean) {
    setReview(next);
    setFailure("");
    requestAnimationFrame(() => summary.current?.focus());
  }
  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy || !valid) return;
    if (expires && expires.getTime() <= Date.now()) {
      setNow(Date.now());
      step(false);
      return;
    }
    if (!review) return step(true);
    setBusy(true);
    setFailure("");
    const auditReason = reason.trim();
    try {
      if (change.kind === "add") {
        const result = await hotelRequest<{ id: string }>(url, {
          flagType: type, instructions: instruction.trim() || null, restrictedNote: restricted ? note.trim() || null : null,
          expiresAt: expires?.toISOString() ?? null, reason: auditReason,
        });
        saved(flagLabel(type) + " added.", result.id);
      } else if (change.kind === "revoke") {
        await hotelRequest(url, { flagId: change.flag.id, version: change.flag.version, reason: auditReason }, "PATCH");
        saved(flagLabel(type) + " revoked.");
      } else if (change.kind === "approve") {
        await hotelRequest(url, { flagId: change.flag.flagId, flagVersion: change.flag.flagVersion, purpose,
          reason: auditReason, expiresAt: expires!.toISOString() });
        saved(purposes[purpose] + " exception approved.");
      } else {
        await hotelRequest(url + "/" + encodeURIComponent(change.item.id), { version: change.item.version, reason: auditReason }, "DELETE");
        saved(purposes[change.item.purpose] + " exception revoked.");
      }
    } catch (error) {
      setFailure(userMessage(error, "Unable to save changes. Refresh and try again."));
      setBusy(false);
    }
  }
  return <Modal isOpen title={review ? "Review changes" : titles[change.kind]} description={subject}
    onClose={() => { if (!busy) close(); }} showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={false}
    unsaved={!!(reason || instruction || note || expiry || review || (adding && type !== "vip"))}
    footer={<>
      {review ? <button className="btn btn-soft" type="button" disabled={busy} onClick={() => step(false)}>Back</button>
        : <ModalCloseButton>Cancel</ModalCloseButton>}
      <button className={review && removing ? "btn btn-danger" : "btn btn-accent"} type="button"
        disabled={busy || !valid || !!failure} onClick={() => void submit()}>
        {busy ? "Saving…" : review ? confirmLabels[change.kind] : "Review changes"}
      </button>
    </>}>
    <form className={css.surface} onSubmit={submit}>
      <div className={css.stack} ref={summary} tabIndex={-1}>
        {(!adding || review) && <div className={css.target}>
          <strong>{subjectLabel}</strong><small>{titles[change.kind]}</small>
        </div>}
        {adding && !review && <label className={css.field}>Flag type
          <select value={type} onChange={e => { setType(e.target.value as FlagType); setNote(""); }}>
            {guestFlagBadges.map(item => <option key={item.type} value={item.type}>{item.label}</option>)}
          </select>
        </label>}
        {change.kind === "revoke" && <div className={css.warning}><TriangleAlert aria-hidden size={18} />
          <span>This removes the flag from the guest’s profile.{type === "do_not_rent" && " Linked exceptions will stop applying."}</span>
        </div>}
        {change.kind === "withdraw" && <div className={css.warning}><TriangleAlert aria-hidden size={18} />
          <span>The exception ending {formatHotelDateTime(change.item.expiresAt)} PHT will stop immediately. Do Not Rent stays active.</span>
        </div>}
        {change.kind === "approve" && <>
          {review ? <strong>{purposes[purpose]}</strong> : <label className={css.field}>Exception purpose
            <select value={purpose} onChange={e => setPurpose(e.target.value as Exception["purpose"])}>
              {change.choices.map(key => <option key={key} value={key}>{purposes[key]}</option>)}
            </select>
          </label>}
          <p>Applies only to this reservation and the current flag version. Other arrival checks still apply.</p>
        </>}
        {change.kind === "add" && type === "do_not_rent" && change.inHouse &&
          <div className={css.warning}><TriangleAlert aria-hidden size={18} />Front Desk must review the in-house stay in Handover.</div>}
        {review ? <>
          {adding && <>
            <div><strong>Front Desk</strong><p>{instruction.trim() || "No instructions"}</p></div>
            {restricted && !!note.trim() && <ManagementNote note={note.trim()} />}
          </>}
          {!removing && <p>{expiryLabel(expires?.toISOString() ?? null)}</p>}
          <div><strong>Reason</strong><p>{reason.trim()}</p></div>
        </> : <>
          {adding && <>
            <TextField label="Front Desk instructions" optional value={instruction} onChange={setInstruction} />
            {restricted && <TextField label="Restricted management note" optional={type !== "do_not_rent"}
              value={note} onChange={setNote} max={1000} hint="Visible to Manager and Owner only." />}
          </>}
          {!removing && <label className={css.field}>
            <span>Expires at · PHT{adding && " (optional)"}</span>
            <input type="datetime-local" value={expiry} aria-label="Expires at · PHT" required={!adding} aria-invalid={badExpiry}
              onChange={event => { setExpiry(event.target.value); setNow(Date.now()); }} />
            {badExpiry && <small className={css.error}>Choose a future date and time.</small>}
          </label>}
          <TextField label={adding ? "Reason" : removing ? "Revocation reason" : "Approval reason"}
            value={reason} onChange={setReason} hint="Recorded in the audit log." />
        </>}
        {failure && <p className={css.error} role="alert">{failure}</p>}
      </div>
    </form>
  </Modal>;
}
