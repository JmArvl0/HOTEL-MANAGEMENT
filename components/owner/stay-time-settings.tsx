"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { hotelRequest, useHotelResource } from "@/components/manager/hotel-operations-client";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";
import { clockLabel, limitClock, stayTimeLabel, STAY_TIME_KINDS, type StayTimeCleaning, type StayTimeKind, type StayTimeRule, type StayTimeSettings } from "@/lib/stay-time";

const endpoint = "/api/owner/stay-time";
const text = (value: number | null) => value === null ? "" : String(value);
const number = (value: string) => value.trim() === "" ? null : Number(value);
const wholeMinutes = (value: string) => value.trim() === "" || (/^\d{1,4}$/.test(value.trim()) && Number(value) <= 1439);
const percent = (value: string) => value.trim() === "" || (/^\d{1,3}(\.\d{1,2})?$/.test(value.trim()) && Number(value) <= 100);

type Saved = (settings: StayTimeSettings) => void;

// Owner settings for early check-in and late checkout. Normal times stay in Critical Policies, prices stay in
// the fee catalog, and the fee rule and approval limits are saved apart. A blank field means "not set".
export default function StayTimeSettingsPanel() {
  const { data, error, loading, refresh, setData } = useHotelResource<StayTimeSettings>(endpoint);
  return <section className="hotel-ops" aria-label="Early check-in and late checkout">
    <h3>Early check-in and late checkout</h3>
    <p>Set the free time, the fee, and how much time each role can approve. Leave a field blank if the hotel has not decided. A blank limit gives no approval to Front Desk, and a blank fee charges nothing.</p>
    {error && <p role="alert">{error}</p>}
    {loading && !data && <p role="status">Loading rules…</p>}
    {data && STAY_TIME_KINDS.map(kind => {
      const rule = data.rules[kind];
      return <section className="hotel-ops" key={kind} aria-label={stayTimeLabel(kind)}>
        <h3>{stayTimeLabel(kind)}</h3>
        <p>Normal {kind === "early_check_in" ? "check-in" : "checkout"} time: {clockLabel(rule.standardTime)}. Change it in Critical Policies.</p>
        <RuleForm key={`rule-${rule.ruleVersion}`} kind={kind} rule={rule} fees={data.fees} onSaved={setData} />
        <LimitForm key={`limit-${rule.limitVersion}`} kind={kind} rule={rule} onSaved={setData} />
      </section>;
    })}
    {data && <section className="hotel-ops" aria-label="Cleaning time by room type">
      <h3>Cleaning time by room type</h3>
      <p>{data.rules.late_checkout.turnoverMinutes === null ? "Set the general cleaning time in the Late checkout fee rule first."
        : `Every room uses ${data.rules.late_checkout.turnoverMinutes} minutes unless its room type needs longer. A time stays provisional until Housekeeping confirms it.`}</p>
      {data.roomTypes.map(type => <CleaningForm key={`${type.id}-${type.version}`} type={type} general={data.rules.late_checkout.turnoverMinutes} onSaved={setData} />)}
    </section>}
    <div className="btn-row"><button type="button" className="btn btn-soft" disabled={loading} onClick={() => void refresh()}>{data ? "Refresh rules" : "Try again"}</button></div>
  </section>;
}

function SettingsForm({ label, valid, body, onSaved, children }: { label: string; valid: boolean; body: Record<string, unknown>; onSaved: Saved; children: ReactNode }) {
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState("");
  const [saving, setSaving] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    setFailure("");
    try {
      onSaved(await hotelRequest<StayTimeSettings>(endpoint, { ...body, reason: reason.trim() }, "PUT"));
    } catch (cause) {
      setFailure(userMessage(cause, "We couldn't save this. Refresh the rules and try again."));
      setSaving(false);
    }
  }
  return <form onSubmit={save} aria-label={label}>
    {failure && <p role="alert">{failure}</p>}
    <fieldset className="stay-time-settings" disabled={saving}>
      <legend>{label}</legend>
      {children}
      <label>Reason for change<input value={reason} onChange={event => setReason(event.target.value)} maxLength={500} required /></label>
      <div className="btn-row"><button type="submit" className="btn btn-accent" disabled={!valid || reason.trim().length < 3}>{saving ? "Saving…" : `Save ${label.toLowerCase()}`}</button></div>
    </fieldset>
  </form>;
}

function Field({ label, value, onChange, valid, hint }: { label: string; value: string; onChange: (value: string) => void; valid: boolean; hint?: string }) {
  return <label>{label}<input inputMode="decimal" placeholder="Not set" value={value} onChange={event => onChange(event.target.value)} aria-invalid={!valid} />{hint && <small>{hint}</small>}</label>;
}

function RuleForm({ kind, rule, fees, onSaved }: { kind: StayTimeKind; rule: StayTimeRule; fees: StayTimeSettings["fees"]; onSaved: Saved }) {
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
  return <SettingsForm label="Fee rule" valid={valid} onSaved={onSaved} body={{
    section: "rule", kind, expectedVersion: rule.ruleVersion, freeMinutes: number(free), feeMode: mode || null, feeCode: catalog ? code : null,
    feePercent: share ? number(first) : null, feeFirstMinutes: share ? number(bandEnd) : null, feeLaterPercent: share ? number(later) : null,
    escalateMinutes: early ? null : number(escalate), managerActionMinutes: early ? null : number(managerAt),
    postToBill: priced && post, turnoverMinutes: early ? null : number(turnover), approvalAlwaysRequired: early && always,
  }}>
    <div className="hotel-ops-fields">
      <Field label="Free time (minutes)" value={free} onChange={setFree} valid={wholeMinutes(free)} />
      <label>Fee<select value={mode} onChange={event => setMode(event.target.value)}>
        <option value="">Not set</option><option value="none">No fee</option><option value="flat">One flat fee</option><option value="per_hour">Per hour</option><option value="percent">Percent of the night&apos;s rate</option>
      </select></label>
      {share && <>
        <Field label="First fee (%)" value={first} onChange={setFirst} valid={percent(first) && Number(first) > 0} hint="The rate after promotions. VAT and service charge are already in it." />
        <Field label="First fee covers up to (minutes)" value={bandEnd} onChange={setBandEnd} valid={wholeMinutes(bandEnd) && Number(bandEnd) > Number(free)} hint={clock(bandEnd) ? `${early ? "From" : "Until"} ${clock(bandEnd)}` : "Counted from the normal time."} />
        <Field label="Fee beyond that (%)" value={later} onChange={setLater} valid={percent(later) && Number(later) > 0} hint="This replaces the first fee. It is not added to it." />
      </>}
      {catalog && <label>Fee from the catalog<select value={code} onChange={event => setCode(event.target.value)} required>
        <option value="">Choose a fee</option>
        {fees.map(fee => <option key={fee.code} value={fee.code}>{fee.name} · {formatPeso(Number(fee.unitAmount))}</option>)}
        {code && !fees.some(fee => fee.code === code) && <option value={code}>{code} (turned off)</option>}
      </select></label>}
      {!early && <Field label="General cleaning time before the next guest (minutes)" value={turnover} onChange={setTurnover} valid={wholeMinutes(turnover)} hint="If blank, a late checkout is refused when another guest needs the room that day." />}
      {!early && <>
        <Field label="Past checkout: escalate to a Manager after (minutes)" value={escalate} onChange={setEscalate} valid={alerts} hint={clock(escalate) ?? "If both are blank, there are no past checkout alerts."} />
        <Field label="Past checkout: Manager must act after (minutes)" value={managerAt} onChange={setManagerAt} valid={alerts} hint={clock(managerAt) ?? "Fill in both alert times, or neither."} />
      </>}
    </div>
    {!early && escalate.trim() !== "" && <p>Once alerts are on, a room whose guest is past checkout also comes off sale for that night when it can no longer be cleaned before check-in.</p>}
    {priced && <label className="hotel-ops-check"><input type="checkbox" checked={post} onChange={event => setPost(event.target.checked)} />Add the fee to the guest bill</label>}
    {early && <label className="hotel-ops-check"><input type="checkbox" checked={always} onChange={event => setAlways(event.target.checked)} />Always need approval, even when the booking states an early arrival time</label>}
  </SettingsForm>;
}

function LimitForm({ kind, rule, onSaved }: { kind: StayTimeKind; rule: StayTimeRule; onSaved: Saved }) {
  const [desk, setDesk] = useState(text(rule.frontDeskMinutes));
  const [manager, setManager] = useState(text(rule.managerMinutes));
  const [managerWaiver, setManagerWaiver] = useState(text(rule.managerWaiver));
  const valid = wholeMinutes(desk) && wholeMinutes(manager) && percent(managerWaiver);
  const until = (value: string) => value.trim() && wholeMinutes(value) ? `${kind === "early_check_in" ? "From" : "Until"} ${limitClock(kind, rule.standardTime, Number(value))}` : undefined;
  return <SettingsForm label="Approval limits" valid={valid} onSaved={onSaved} body={{
    section: "limits", kind, expectedVersion: rule.limitVersion, frontDeskMinutes: number(desk), managerMinutes: number(manager),
    managerWaiver: number(managerWaiver),
  }}>
    <div className="hotel-ops-fields">
      <Field label="Front Desk can approve up to (minutes)" value={desk} onChange={setDesk} valid={wholeMinutes(desk)} hint={until(desk) ?? "If blank, every request goes to a Manager."} />
      <Field label="Manager can approve up to (minutes)" value={manager} onChange={setManager} valid={wholeMinutes(manager)} hint={until(manager) ?? "If blank, a Manager can approve any time."} />
      <Field label="Manager can waive up to (% of the fee)" value={managerWaiver} onChange={setManagerWaiver} valid={percent(managerWaiver)} hint="If blank, only you can waive. Front Desk never waives." />
    </div>
  </SettingsForm>;
}

function CleaningForm({ type, general, onSaved }: { type: StayTimeCleaning; general: number | null; onSaved: Saved }) {
  const [minutes, setMinutes] = useState(text(type.minutes));
  const [confirmed, setConfirmed] = useState(type.confirmedAt !== null);
  const blank = minutes.trim() === "";
  const valid = blank ? type.minutes !== null : general !== null && wholeMinutes(minutes) && Number(minutes) >= general;
  return <SettingsForm label={`Cleaning time for ${type.name}`} valid={valid} onSaved={onSaved} body={{
    section: "cleaning", roomTypeId: type.id, minutes: number(minutes), confirmed: !blank && confirmed, expectedVersion: type.version,
  }}>
    <div className="hotel-ops-fields">
      <Field label="Cleaning time (minutes)" value={minutes} onChange={setMinutes} valid={blank || valid} hint={general === null ? "Set the general cleaning time first." : `If blank, ${general} minutes. It cannot be less than that.`} />
    </div>
    {type.minutes !== null && <p>{type.confirmedAt ? `Confirmed by Housekeeping, recorded by ${type.confirmedBy ?? "the Owner"}.` : "Provisional. Housekeeping has not confirmed this time."}</p>}
    <label className="hotel-ops-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={blank} />Housekeeping confirmed this time</label>
  </SettingsForm>;
}
