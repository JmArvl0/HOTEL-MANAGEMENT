"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { hotelRequest } from "@/components/manager/hotel-operations-client";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";
import { clockLabel, limitClock, stayTimeLabel, type StayTimeCleaning, type StayTimeKind, type StayTimeRule, type StayTimeSettings } from "@/lib/stay-time";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { ModalRows } from "@/components/ui/modal-parts";

const endpoint = "/api/owner/stay-time";
const text = (value: number | null) => value === null ? "" : String(value);
const number = (value: string) => value.trim() === "" ? null : Number(value);
const wholeMinutes = (value: string) => value.trim() === "" || (/^\d{1,4}$/.test(value.trim()) && Number(value) <= 1439);
const percent = (value: string) => value.trim() === "" || (/^\d{1,3}(\.\d{1,2})?$/.test(value.trim()) && Number(value) <= 100);

type Saved = (settings: StayTimeSettings) => void;
type SaveState = { onSaved: Saved; onBusy: (busy: boolean) => void };
const panels = ["Fee rule", "Approval limits"] as const;

/** One early, late or cleaning-time rule. Normal times stay in Critical Policies, prices stay in Hotel fees, and the
 *  fee rule and approval limits are saved apart. A blank field means "not set". */
export function StayTimeDialog({ settings, target, onSaved, onClose }: { settings: StayTimeSettings; target: StayTimeKind | { room: string }; onSaved: Saved; onClose: () => void }) {
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [panel, select] = useState(0);
  const id = useId();
  const saved = (label: string): Saved => next => { onSaved(next); setDone(`${label} saved.`); };
  const kind = typeof target === "string" ? target : undefined, type = typeof target === "string" ? undefined : settings.roomTypes.find(item => item.id === target.room);
  const rule = kind && settings.rules[kind], general = settings.rules.late_checkout.turnoverMinutes;
  if (!rule && !type) return null;
  return <Modal isOpen onClose={onClose} closeOnOverlayClick={false} showCloseButton={!busy} closeOnEscape={!busy}
    className="staff-task-dialog ax-dialog hs-dialog hm-dialog hm-stay" title={kind ? stayTimeLabel(kind) : `${type!.name} cleaning`}
    description={kind ? `Normal ${kind === "early_check_in" ? "check-in" : "checkout"} is ${clockLabel(rule!.standardTime)}. Set this in Critical Policies.` : "How long this room type needs before the next guest"}
    aside={rule ? <><h3>Current rule</h3>
      <p className="modal-aside-value modal-aside-name">{rule.freeMinutes === null ? "No free time set" : `${rule.freeMinutes} minutes free`}</p>
      <ModalRows rows={[
        ["Fee", rule.feeMode === null ? "Not set" : rule.feeMode === "none" ? "No fee" : rule.feeMode === "percent" ? `${rule.feePercent}% for ${rule.feeFirstMinutes} min, then ${rule.feeLaterPercent}%`
          : `${settings.fees.find(fee => fee.code === rule.feeCode)?.name ?? rule.feeCode}${rule.feeMode === "per_hour" ? ", per hour" : ""}`],
        ["Front Desk approves", rule.frontDeskMinutes === null ? "None" : `Up to ${rule.frontDeskMinutes} minutes`],
        ["Manager approves", rule.managerMinutes === null ? "Any time" : `Up to ${rule.managerMinutes} minutes`],
        ["Manager can waive", rule.managerWaiver === null ? "None" : `Up to ${rule.managerWaiver}%`],
        ["Post fee to bill", rule.postToBill ? "Yes" : "No"],
      ]} /></>
      : <><h3>Cleaning time in use</h3><p className="modal-aside-value">{type!.minutes ?? general ?? "Not set"}</p><p>{(type!.minutes ?? general) !== null ? "minutes between guests" : "No time is set yet."}</p></>}
    footer={<div className="staff-task-actions"><ModalCloseButton disabled={busy} /></div>}>
    <div className="hs-form hm-form" onChange={() => setDone("")}>
      {done && <p className="hs-note hf-saved" role="status"><CheckCircle2 size={19} aria-hidden />{done}</p>}
      {kind && rule && <>
        <SlidingRail active={panels[panel]} role="tablist" aria-label="Stay settings" scrollControls>
          {panels.map((label, index) => <button key={label} type="button" role="tab" id={`${id}-tab-${index}`}
            aria-controls={`${id}-panel-${index}`} aria-selected={index === panel} disabled={busy} tabIndex={index === panel ? 0 : -1}
            onClick={() => { select(index); setDone(""); }}>{label}</button>)}
        </SlidingRail>
        {/* Keep the other draft intact when switching between separately versioned settings. */}
        <div role="tabpanel" id={`${id}-panel-0`} aria-labelledby={`${id}-tab-0`} hidden={panel !== 0}>
          <RuleForm key={rule.ruleVersion} kind={kind} rule={rule} fees={settings.fees} onSaved={saved("Fee rule")} onBusy={setBusy} />
        </div>
        <div role="tabpanel" id={`${id}-panel-1`} aria-labelledby={`${id}-tab-1`} hidden={panel !== 1}>
          <LimitForm key={rule.limitVersion} kind={kind} rule={rule} onSaved={saved("Approval limits")} onBusy={setBusy} />
        </div>
      </>}
      {type && <CleaningForm key={type.version} type={type} general={general} onBusy={setBusy} onSaved={saved("Cleaning time")} />}
    </div>
  </Modal>;
}

function SettingsForm({ label, valid, body, onSaved, onBusy, children }: SaveState & { label: string; valid: boolean; body: Record<string, unknown>; children: ReactNode }) {
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState("");
  const [saving, setSaving] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || saving || reason.trim().length < 3) return;
    onBusy(true);
    setSaving(true);
    setFailure("");
    try {
      onSaved(await hotelRequest<StayTimeSettings>(endpoint, { ...body, reason: reason.trim() }, "PUT"));
    } catch (cause) {
      setFailure(userMessage(cause, "We couldn't save this. Refresh the rules and try again."));
    } finally {
      onBusy(false);
      setSaving(false);
    }
  }
  return <form onSubmit={save} aria-label={label}>
    {failure && <p className="hs-note hr-error" role="alert">{failure}</p>}
    <div className="stay-time-settings" inert={saving}>
      {children}
      <label className="hs-field">Reason for change<input value={reason} onChange={event => setReason(event.target.value)} placeholder="Why is this changing?" minLength={3} maxLength={500} required /></label>
      {reason.length > 0 && reason.trim().length < 3 && <p role="status">Use at least 3 characters for the reason.</p>}
      <div className="btn-row"><button type="submit" className="btn btn-accent" disabled={saving || !valid || reason.trim().length < 3}>{saving ? "Saving…" : `Save ${label.toLowerCase()}`}</button></div>
    </div>
  </form>;
}

function Field({ label, value, onChange, valid, hint }: { label: string; value: string; onChange: (value: string) => void; valid: boolean; hint?: string }) {
  return <label className="hs-field">{label}<input inputMode="decimal" placeholder="Not set" value={value} onChange={event => onChange(event.target.value)} aria-invalid={(!valid && value.trim() !== "") || undefined} />{hint && <small>{hint}</small>}</label>;
}

function RuleForm({ kind, rule, fees, onSaved, onBusy }: SaveState & { kind: StayTimeKind; rule: StayTimeRule; fees: StayTimeSettings["fees"] }) {
  const early = kind === "early_check_in";
  const [free, setFree] = useState(text(rule.freeMinutes));
  const [mode, setMode] = useState<string>(rule.feeMode ?? "");
  const [code, setCode] = useState(rule.feeCode ?? "");
  const [post, setPost] = useState(rule.postToBill);
  const [turnover, setTurnover] = useState(text(rule.turnoverMinutes));
  const [always, setAlways] = useState(rule.approvalAlwaysRequired);
  const [first, setFirst] = useState(text(rule.feePercent));
  const [bandEnd, setBandEnd] = useState(text(rule.feeFirstMinutes));
  const [later, setLater] = useState(text(rule.feeLaterPercent));
  const [escalate, setEscalate] = useState(text(rule.escalateMinutes));
  const [managerAt, setManagerAt] = useState(text(rule.managerActionMinutes));
  const share = mode === "percent";
  const catalog = mode === "flat" || mode === "per_hour";
  const priced = catalog || share;
  const alerts = wholeMinutes(escalate) && wholeMinutes(managerAt) && (escalate.trim() === "") === (managerAt.trim() === "") && (escalate.trim() === "" || Number(managerAt) > Number(escalate));
  const valid = wholeMinutes(free) && wholeMinutes(turnover) && alerts && (!catalog || code !== "")
    && (!share || (Number(first) > 0 && percent(first) && Number(later) > 0 && percent(later) && wholeMinutes(bandEnd) && Number(bandEnd) > Number(free)));
  const clock = (value: string) => value.trim() && wholeMinutes(value) ? limitClock(kind, rule.standardTime, Number(value)) : undefined;
  return <SettingsForm label="Fee rule" valid={valid} onSaved={onSaved} onBusy={onBusy} body={{
    section: "rule", kind, expectedVersion: rule.ruleVersion, freeMinutes: number(free), feeMode: mode || null, feeCode: catalog ? code : null,
    feePercent: share ? number(first) : null, feeFirstMinutes: share ? number(bandEnd) : null, feeLaterPercent: share ? number(later) : null,
    escalateMinutes: early ? null : number(escalate), managerActionMinutes: early ? null : number(managerAt),
    postToBill: priced && post, turnoverMinutes: early ? null : number(turnover), approvalAlwaysRequired: early && always,
  }}>
    <div className="hm-pair">
      <Field label="Free time (minutes)" value={free} onChange={setFree} valid={wholeMinutes(free)} hint={clock(free) ? `${early ? "From" : "Until"} ${clock(free)}` : undefined} />
      <label className="hs-field">Fee<select value={mode} onChange={event => setMode(event.target.value)}>
        <option value="">Not set</option><option value="none">No fee</option><option value="flat">One flat fee</option><option value="per_hour">Per hour</option><option value="percent">Percent of the night&apos;s rate</option>
      </select></label>
      {share && <>
        <Field label="First fee (%)" value={first} onChange={setFirst} valid={percent(first) && Number(first) > 0} hint="The rate after promotions. VAT and service charge are already in it." />
        <Field label="First fee covers up to (minutes)" value={bandEnd} onChange={setBandEnd} valid={wholeMinutes(bandEnd) && Number(bandEnd) > Number(free)} hint={clock(bandEnd) ? `${early ? "From" : "Until"} ${clock(bandEnd)}` : "Counted from the normal time."} />
        <Field label="Fee beyond that (%)" value={later} onChange={setLater} valid={percent(later) && Number(later) > 0} hint="Replaces the first fee." />
      </>}
      {catalog && <label className="hs-field">Fee from the list<select value={code} onChange={event => setCode(event.target.value)} required>
        <option value="">Choose a fee</option>
        {fees.map(fee => <option key={fee.code} value={fee.code}>{fee.name} · {formatPeso(Number(fee.unitAmount))}</option>)}
        {code && !fees.some(fee => fee.code === code) && <option value={code}>{code} (turned off)</option>}
      </select></label>}
      {!early && <Field label="General cleaning time before the next guest (minutes)" value={turnover} onChange={setTurnover} valid={wholeMinutes(turnover)} hint="Leave blank to block late checkout before a same-day arrival." />}
      {!early && <>
        <Field label="Past checkout · escalate to a Manager after (minutes)" value={escalate} onChange={setEscalate} valid={alerts} hint={clock(escalate) ?? "If both are blank, there are no past checkout alerts."} />
        <Field label="Past checkout · Manager must act after (minutes)" value={managerAt} onChange={setManagerAt} valid={alerts} hint={clock(managerAt) ?? "Fill in both alert times, or neither."} />
      </>}
    </div>
    {!early && !alerts && <p role="alert">Set both alerts or leave both blank. The Manager deadline must follow escalation.</p>}
    {!early && alerts && escalate.trim() !== "" && <p>With alerts on, a room comes off sale tonight if a late departure leaves too little time to clean it before check-in.</p>}
    {share && !valid && alerts && wholeMinutes(free) && wholeMinutes(turnover) &&
      <p role="alert">Both rates must be above 0% and at most 100%. The first fee must extend past the free time.</p>}
    {priced && <label className="hm-check"><input type="checkbox" checked={post} onChange={event => setPost(event.target.checked)} />Add the fee to the guest bill</label>}
    {early && <label className="hm-check"><input type="checkbox" checked={always} onChange={event => setAlways(event.target.checked)} />Always need approval, even when the booking states an early arrival time</label>}
  </SettingsForm>;
}

function LimitForm({ kind, rule, onSaved, onBusy }: SaveState & { kind: StayTimeKind; rule: StayTimeRule }) {
  const [desk, setDesk] = useState(text(rule.frontDeskMinutes));
  const [manager, setManager] = useState(text(rule.managerMinutes));
  const [managerWaiver, setManagerWaiver] = useState(text(rule.managerWaiver));
  const valid = wholeMinutes(desk) && wholeMinutes(manager) && percent(managerWaiver);
  const until = (value: string) => value.trim() && wholeMinutes(value) ? `${kind === "early_check_in" ? "From" : "Until"} ${limitClock(kind, rule.standardTime, Number(value))}` : undefined;
  return <SettingsForm label="Approval limits" valid={valid} onSaved={onSaved} onBusy={onBusy} body={{
    section: "limits", kind, expectedVersion: rule.limitVersion, frontDeskMinutes: number(desk), managerMinutes: number(manager),
    managerWaiver: number(managerWaiver),
  }}>
    <div className="hm-pair">
      <Field label="Front Desk can approve up to (minutes)" value={desk} onChange={setDesk} valid={wholeMinutes(desk)} hint={until(desk) ?? "If blank, every request goes to a Manager."} />
      <Field label="Manager can approve up to (minutes)" value={manager} onChange={setManager} valid={wholeMinutes(manager)} hint={until(manager) ?? "If blank, a Manager can approve any time."} />
      <Field label="Manager can waive up to (% of the fee)" value={managerWaiver} onChange={setManagerWaiver} valid={percent(managerWaiver)} hint="Leave blank for Owner-only waivers." />
    </div>
  </SettingsForm>;
}

function CleaningForm({ type, general, onSaved, onBusy }: SaveState & { type: StayTimeCleaning; general: number | null }) {
  const [minutes, setMinutes] = useState(text(type.minutes));
  const [confirmed, setConfirmed] = useState(type.confirmedAt !== null);
  const blank = minutes.trim() === "";
  const valid = blank ? type.minutes !== null : general !== null && wholeMinutes(minutes) && Number(minutes) >= general;
  return <SettingsForm label={`Cleaning time for ${type.name}`} valid={valid} onSaved={onSaved} onBusy={onBusy} body={{
    section: "cleaning", roomTypeId: type.id, minutes: number(minutes), confirmed: !blank && confirmed, expectedVersion: type.version,
  }}>
    <div className="hm-pair">
      <Field label="Cleaning time (minutes)" value={minutes} onChange={setMinutes} valid={blank || valid} hint={general === null ? "Set the general cleaning time first." : `If blank, ${general} minutes. It cannot be less than that.`} />
    </div>
    {type.minutes !== null && <p>{type.confirmedAt ? `Confirmed by Housekeeping, recorded by ${type.confirmedBy ?? "the Owner"}.` : "Provisional. Housekeeping has not confirmed this time."}</p>}
    <label className="hm-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={blank} />Housekeeping confirmed this time</label>
  </SettingsForm>;
}
