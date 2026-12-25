"use client";

import { useCallback, useId, useState, type ReactNode } from "react";
import { ArrowRight, BedDouble, CalendarDays, DoorOpen, Minus, Plus, SlidersHorizontal, Undo2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { PastChanges } from "@/components/ui/past-changes";
import { HavenDatePickers } from "@/components/ui/haven-date-pickers";
import { summarizePolicyChanges } from "@/components/owner/owner-primitives";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { inclusiveTaxBreakdown } from "@/lib/accounting";
import { analyticsDay, shiftDate } from "@/lib/analytics/types";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { useUnsavedChanges } from "@/components/ui/unsaved-changes";
import { POLICY_CHANGED_MESSAGE } from "@/lib/error-messages";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";
import type { OccupantPolicy } from "@/lib/hotel-operations";
import { GUEST_CHECK_KEYS, checkDateProblem, clock, count, minutes, otherSettings, policyPayload, refundPercent, rulesFrom, soonestCheckDate, timeZoneOk, toTime, type RuleKey, type Rules } from "@/lib/policy-rules";
import type { RecordItem } from "@/lib/types";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "./hotel-policies.css";
import { Axis, Before, Grip, Lane } from "./policy-rail";

const NIGHTS = 3, DEPOSIT = 5000, BILL = 10000, today = analyticsDay(new Date()), soonest = soonestCheckDate(today);
const day = (date: string, long?: boolean) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(long ? { weekday: "short" } : {}), ...(date.slice(0, 4) !== today.slice(0, 4) && long ? { year: "numeric" } : {}) }).format(new Date(`${date}T00:00:00Z`));
const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const spanFor = (rules: Rules) => Math.max(21, Math.ceil(Math.max(rules.full, rules.modification + 1) * 1.4 / 7) * 7);

const FIELDS: { key: keyof Rules; name: string; show: (rules: Rules) => string }[] = [
  { key: "full", name: "Free cancellation until", show: r => `${count(r.full, "day")} before arrival` },
  { key: "partial", name: "Partial refund until", show: r => `${count(r.partial, "day")} before arrival` },
  { key: "percent", name: "Partial refund amount", show: r => `${r.percent}% of the deposit` },
  { key: "modification", name: "Changes approved at once", show: r => `More than ${count(r.modification, "day")} before arrival` },
  { key: "checkIn", name: "Check-in opens", show: r => clock(r.checkIn) }, { key: "noShow", name: "No-show after", show: r => clock(r.noShow) }, { key: "checkOut", name: "Checkout by", show: r => clock(r.checkOut) },
  { key: "timezone", name: "Hotel time zone", show: r => r.timezone }, { key: "age", name: "Minimum booking age", show: r => String(r.age) },
  { key: "register", name: "Name every guest from", show: r => r.register ? day(r.register, true) : "Not set" }, { key: "ageFrom", name: "Check the main guest’s age from", show: r => r.ageFrom ? day(r.ageFrom, true) : "Not set" },
  { key: "vat", name: "VAT", show: r => `${r.vat}%` }, { key: "service", name: "Service charge", show: r => `${r.service}%` },
];

function Stepper({ label, value, set, min = 0, max, step = 1, unit, whole = true }: { label: string; value: number; set: (value: number) => void; min?: number; max: number; step?: number; unit: string; whole?: boolean }) {
  const [typed, setTyped] = useState<string>();
  const commit = () => { const next = Number(typed); if (typed?.trim() && Number.isFinite(next)) set(clamp(whole ? Math.round(next) : Math.round(next * 100) / 100, min, max)); setTyped(undefined); };
  return <span className="policy-step"><button type="button" aria-label={`${label}: less`} disabled={value <= min} onClick={() => set(clamp(value - step, min, max))}><Minus size={16} aria-hidden /></button>
    <label><input aria-label={label} inputMode={whole ? "numeric" : "decimal"} value={typed ?? value} onChange={event => setTyped(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === "Enter") commit(); }} /><span aria-hidden="true">{unit}</span></label>
    <button type="button" aria-label={`${label}: more`} disabled={value >= max} onClick={() => set(clamp(value + step, min, max))}><Plus size={16} aria-hidden /></button></span>;
}
const Rule = ({ tone, name, note, changed, children }: { tone?: string; name: string; note: ReactNode; changed?: boolean; children?: ReactNode }) =>
  <li className="policy-rule"><i data-tone={tone} aria-hidden="true" /><div><strong>{name}{changed && <em>Edited</em>}</strong><p>{note}</p></div>{children && <div className="policy-set">{children}</div>}</li>;
const Clock = ({ label, value, set }: { label: string; value: string; set: (value: string) => void }) => <input className="policy-input" type="time" aria-label={label} value={value} onChange={event => { if (event.target.value) set(event.target.value); }} />;

type Change = { id: number | string; created_at: string; actorName?: string; after_data?: Row };
type Row = Record<string, unknown>;
type Loaded = { row: RecordItem; guests: OccupantPolicy | null; trail: Change[] | null };

async function read(url: string) {
  const response = await fetchPublic(url, { cache: "no-store" }), body = await readResponse(response);
  if (!response.ok || !body.data) throw new Error(body.error);
  return body.data;
}
/** The Owner's answer also carries the past changes. Guest checks can fail alone; the rest still opens. */
async function readPolicies(role: "admin" | "owner"): Promise<Loaded> {
  const [data, guests] = await Promise.all([read(`/api/${role}/data?section=policy`), read("/api/admin/occupant-policy").catch(() => null)]);
  return role === "owner" ? { row: data.policy, guests, trail: data.trail ?? [] } : { row: data, guests, trail: null };
}

/** Every hotel rule on one sample stay. Admin and Owner share it. */
export default function HotelPolicies({ role, notify }: { role: "admin" | "owner"; notify: (message: string, tone?: "success" | "warning") => void }) {
  const [data, setData] = useState<Loaded>(), [failed, setFailed] = useState(false);
  const reload = useCallback(async () => { const next = await readPolicies(role); setData(next); return next; }, [role]);
  const load = useCallback(async (signal?: AbortSignal) => {
    setFailed(false);
    try { const next = await readPolicies(role); if (!signal?.aborted) setData(next); } catch { if (!signal?.aborted) setFailed(true); }
  }, [role]);
  useInitialLoad(load);
  if (data) return <Policies data={data} reload={reload} notify={notify} />;
  return <section className="si-workspace gv hs policy" aria-label="Hotel policies"><header className="si-title"><h1>Hotel policies</h1></header>
    {failed ? <div className="si-box hs-cleared" role="alert"><span>The hotel policies could not be loaded.</span><button type="button" className="si-button" onClick={() => void load()}>Try again</button></div> : <p role="status">Loading policies…</p>}</section>;
}

function Policies({ data, reload, notify }: { data: Loaded; reload: () => Promise<Loaded>; notify: (message: string, tone?: "success" | "warning") => void }) {
  const { row, guests, trail } = data, saved = rulesFrom(row, guests);
  // Only what the person changed is kept here, so a refresh never undoes their edits.
  const [edits, setEdits] = useState<Partial<Rules>>({}), draft: Rules = { ...saved, ...edits };
  const [arrival, setArrival] = useState(shiftDate(today, 28)), [test, setTest] = useState(10);
  const [frozen, setFrozen] = useState<number>(), [reviewing, setReviewing] = useState(false), [zoneOpen, setZoneOpen] = useState(false);
  const zones = useId();
  const put = (part: Partial<Rules>) => setEdits(now => ({ ...now, ...part }));
  const setFull = (value: number) => put({ full: clamp(value, draft.partial, 365) }), setPartial = (value: number) => put({ partial: clamp(value, 0, draft.full) }), setChange = (value: number) => put({ modification: clamp(value, 0, 365) });

  const changed = FIELDS.filter(field => saved[field.key] !== draft[field.key]), edited = (...keys: (keyof Rules)[]) => changed.some(field => keys.includes(field.key));
  useUnsavedChanges(changed.length > 0);
  const dateError = (key: "register" | "ageFrom") => ({ cleared: "This rule cannot be cleared once it is set. Choose a later date.", "too-soon": `Choose ${day(soonest)} or later, so staff have 7 days to prepare.`, none: "" })[checkDateProblem(draft[key], saved[key], today) ?? "none"];
  const zoneError = timeZoneOk(draft.timezone) ? "" : "Enter a time zone such as Asia/Manila.";
  const blocked = Boolean(dateError("register") || dateError("ageFrom") || zoneError);

  // One cell per day. The last cell is the arrival day.
  const span = frozen ?? spanFor(draft), cells = span + 1, after = (days: number) => clamp((span - days + 1) / cells, 0, 1), dayAt = (fraction: number) => cells - Math.round(fraction * cells);
  const before = (days: number) => shiftDate(arrival, -days), tested = clamp(test, 0, span), back = refundPercent(draft, tested), was = refundPercent(saved, tested);
  const hold = (held: boolean) => setFrozen(held ? span : undefined);
  const gap = span > 84 ? Math.ceil(span / 28) * 7 : span > 28 ? 14 : 7, marks = Array.from({ length: Math.floor(span / gap) + 1 }, (_, index) => index * gap).map(days => ({ at: (span - days + .5) / cells, text: days ? day(before(days)) : <>Arrival</>, strong: !days }));
  const at = (time: string) => minutes(time) / 1440, leave = shiftDate(arrival, NIGHTS), ready = minutes(draft.checkIn) - minutes(draft.checkOut);
  const hours = [["12 AM", 0], ["6 AM", .25], ["12 PM", .5], ["6 PM", .75], ["12 AM", 1]].map(([text, place]) => ({ text, at: Number(place) }));
  const length = (total: number) => [Math.floor(total / 60) && count(Math.floor(total / 60), "hour"), total % 60 && count(total % 60, "minute")].filter(Boolean).join(" ");
  const nudge = (time: string, right: number) => minutes(time) === 1439 && right < 0 ? "23:45" : toTime(minutes(time) + right * 15);
  const partialDays = draft.full > draft.partial, bill = inclusiveTaxBreakdown(BILL, Math.round(draft.vat * 100), Math.round(draft.service * 100));

  /** Two records hold these rules. Each is sent only when it changed, and leaves the edits once it is saved. */
  async function save(reason: string) {
    const send = async (url: string, payload: unknown) => {
      const response = await fetchPublic(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }), body = await readResponse(response);
      if (response.ok) return;
      if (response.status === 409) await reload().catch(() => undefined);
      throw new Error(/changed/i.test(body.error ?? "") ? POLICY_CHANGED_MESSAGE : body.error);
    };
    const settle = async (keep: (key: RuleKey) => boolean) => {
      await reload();
      setEdits(now => Object.fromEntries(Object.entries(now).filter(([key]) => keep(key as RuleKey))));
    };
    const guestCheck = (key: RuleKey) => GUEST_CHECK_KEYS.includes(key), guestsToo = Boolean(guests) && changed.some(field => guestCheck(field.key));
    if (changed.some(field => !guestCheck(field.key))) { await send("/api/admin/policy", policyPayload(row, draft, reason)); await settle(guestCheck); }
    if (guestsToo) { await send("/api/admin/occupant-policy", { registerEffectiveFrom: draft.register || null, ageEffectiveFrom: draft.ageFrom || null, version: guests!.version, reason }); await settle(() => false); }
    setReviewing(false); setZoneOpen(false);
    notify("Policies saved. New bookings use these rules from now on.");
  }
  const freeUntil = (rules: Rules) => `${day(before(rules.full), true)}`;

  return <section className="si-workspace gv hs policy" aria-label="Hotel policies">
    <header className="si-title"><div><h1>Hotel policies</h1><p className="gv-muted">Changes apply to new bookings only. Existing bookings keep the rules they were made with.</p></div>
      <p className="policy-version">Version {String(row.version)}{row.updated_at ? `, saved ${day(analyticsDay(new Date(String(row.updated_at))), true)}` : ""}</p></header>

    <div className="si-box policy-stay">
      <header className="policy-sample"><h2>A sample stay</h2><label><span>Arrives</span><input className="policy-input" type="date" min={shiftDate(today, 1)} value={arrival} onChange={event => { if (event.target.value > today) setArrival(event.target.value); }} /></label></header>

      <section className="policy-stop" aria-labelledby="policy-before"><span className="policy-node" aria-hidden="true"><CalendarDays size={18} /></span>
        <h3 id="policy-before">Before arrival <small>Drag a number to move a rule</small></h3>
        <div className="policy-rail" style={{ "--cell": `${100 / cells}%` } as React.CSSProperties}>
          <div className="policy-track" data-lanes="2">
            <Lane parts={[{ key: "full", from: 0, to: after(draft.full), tone: "good", text: "Full refund" }, { key: "part", from: after(draft.full), to: after(draft.partial), tone: "warn", text: `${draft.percent}% back` }, { key: "none", from: after(draft.partial), to: 1, tone: "bad", text: "No refund" }]} />
            <Lane slim parts={[{ key: "auto", from: 0, to: after(draft.modification + 1), tone: "info", text: "Changes approved at once" }, { key: "ask", from: after(draft.modification + 1), to: 1, tone: "plain", text: "Manager decides" }]} />
            {edited("full") && <Before at={after(saved.full)} />}{edited("partial") && <Before at={after(saved.partial)} />}
            <i className="policy-needle" aria-hidden="true" style={{ left: `${(span - tested + .5) / cells * 100}%` }} />
            <Grip place="top" tone="good" at={after(draft.full)} badge={String(draft.full)} label="Free cancellation, days before arrival" text={`${count(draft.full, "day")} before arrival, ${day(before(draft.full))}`} min={draft.partial} max={365} now={draft.full} onHold={hold} onDrag={f => setFull(clamp(dayAt(f), 0, span))} onStep={n => setFull(draft.full - n)} />
            <Grip place="top" tone="warn" at={after(draft.partial)} badge={String(draft.partial)} label="Partial refund, days before arrival" text={`${count(draft.partial, "day")} before arrival, ${day(before(draft.partial))}`} min={0} max={draft.full} now={draft.partial} onHold={hold} onDrag={f => setPartial(dayAt(f))} onStep={n => setPartial(draft.partial - n)} />
            <Grip place="bottom" tone="info" at={after(draft.modification + 1)} badge={String(draft.modification)} label="Changes need a manager, days before arrival" text={`From ${count(draft.modification, "day")} before arrival, ${day(before(draft.modification))}`} min={0} max={365} now={draft.modification} onHold={hold} onDrag={f => setChange(clamp(dayAt(f) - 1, 0, span))} onStep={n => setChange(draft.modification - n)} />
          </div>
          <Axis marks={marks} />
          <input className="policy-scrub" type="range" min={0} max={span} value={span - tested} aria-label="Cancellation day to test" aria-valuetext={`${day(before(tested), true)}, ${back}% refund`} onChange={event => setTest(span - Number(event.target.value))} />
        </div>
        <div className="policy-test" data-tone={back === 100 ? "good" : back ? "warn" : "bad"}>
          <label><span>If the guest cancels on</span><input className="policy-input" type="date" min={before(span)} max={arrival} value={before(tested)} onChange={event => { if (event.target.value) setTest(clamp(between(event.target.value, arrival), 0, span)); }} /></label>
          <p role="status"><b>{back ? `${formatPeso(DEPOSIT * back / 100)} back` : "Nothing back"}</b><span>of a {formatPeso(DEPOSIT)} deposit, {tested ? `${count(tested, "day")} before arrival` : "on arrival day"}.{was !== back && <strong> Current rule: {was ? formatPeso(DEPOSIT * was / 100) : "nothing"} back.</strong>}</span></p>
        </div>
        <ul className="policy-rules">
          <Rule tone="good" name="Free cancellation" changed={edited("full")} note={<>Full refund until <b>{day(before(draft.full), true)}</b></>}><Stepper label="Free cancellation days" value={draft.full} set={setFull} min={draft.partial} max={365} unit={draft.full === 1 ? "day" : "days"} /></Rule>
          <Rule tone="warn" name="Partial refund" changed={edited("partial", "percent")} note={partialDays ? <>{draft.percent}% back from {day(before(draft.full - 1))} to <b>{day(before(draft.partial), true)}</b></> : "Not used. It has the same day as free cancellation."}>
            <Stepper label="Partial refund percent" value={draft.percent} set={percent => put({ percent })} max={100} step={5} unit="%" whole={false} /><Stepper label="Partial refund days" value={draft.partial} set={setPartial} max={draft.full} unit={draft.partial === 1 ? "day" : "days"} /></Rule>
          <Rule tone="bad" name="No refund" note={draft.partial ? <>From <b>{day(before(draft.partial - 1), true)}</b>, and for a no-show</> : "Only for a no-show"} />
          <Rule tone="info" name="Guest changes the booking" changed={edited("modification")} note={<>Approved at once until <b>{day(before(draft.modification + 1), true)}</b>. After that, or if a room must be chosen, a manager decides.</>}><Stepper label="Days before arrival when a manager decides" value={draft.modification} set={setChange} max={365} unit={draft.modification === 1 ? "day" : "days"} /></Rule>
        </ul>
      </section>

      <section className="policy-stop" aria-labelledby="policy-arrive"><span className="policy-node" aria-hidden="true"><DoorOpen size={18} /></span>
        <h3 id="policy-arrive">Arrival day <small>{day(arrival, true)}</small></h3>
        <div className="policy-rail"><div className="policy-track">
          <Lane parts={[{ key: "wait", from: 0, to: at(draft.checkIn), tone: "plain", text: "Not open yet" }, { key: "open", from: at(draft.checkIn), to: Math.max(at(draft.checkIn), at(draft.noShow)), tone: "info", text: "Check-in open" }, { key: "gone", from: Math.max(at(draft.checkIn), at(draft.noShow)), to: 1, tone: "bad", text: "No-show" }]} />
          {edited("checkIn") && <Before at={at(saved.checkIn)} />}{edited("noShow") && <Before at={at(saved.noShow)} />}
          <Grip place="top" tone="info" at={at(draft.checkIn)} badge={clock(draft.checkIn)} label="Check-in opens" text={clock(draft.checkIn)} min={0} max={1439} now={minutes(draft.checkIn)} onDrag={f => put({ checkIn: toTime(f * 1440) })} onStep={n => put({ checkIn: nudge(draft.checkIn, n) })} />
          <Grip place="top" tone="bad" at={at(draft.noShow)} badge={clock(draft.noShow)} label="No-show after" text={clock(draft.noShow)} min={0} max={1439} now={minutes(draft.noShow)} onDrag={f => put({ noShow: toTime(f * 1440) })} onStep={n => put({ noShow: nudge(draft.noShow, n) })} />
        </div><Axis marks={hours} /></div>
        {minutes(draft.noShow) <= minutes(draft.checkIn) && <p className="policy-caution" role="alert">No-show starts before check-in opens. Every guest would count as late.</p>}
        <ul className="policy-rules">
          <Rule tone="info" name="Check-in opens" changed={edited("checkIn")} note={row.early_check_in_allowed ? "Early check-in is offered on request" : "Early check-in is not offered"}><Clock label="Check-in opens" value={draft.checkIn} set={checkIn => put({ checkIn })} /></Rule>
          <Rule tone="bad" name="No-show after" changed={edited("noShow")} note="A guest who has not arrived by then loses the deposit"><Clock label="No-show after" value={draft.noShow} set={noShow => put({ noShow })} /></Rule>
        </ul>
      </section>

      <section className="policy-stop" aria-labelledby="policy-leave"><span className="policy-node" aria-hidden="true"><BedDouble size={18} /></span>
        <h3 id="policy-leave">Checkout day <small>{day(leave, true)}, after {NIGHTS} nights</small></h3>
        <div className="policy-rail"><div className="policy-track">
          <Lane parts={[{ key: "in", from: 0, to: at(draft.checkOut), tone: "info", text: "Guest can stay" }, { key: "clean", from: at(draft.checkOut), to: Math.max(at(draft.checkOut), at(draft.checkIn)), tone: "warn", text: "Clean" }, { key: "next", from: Math.max(at(draft.checkOut), at(draft.checkIn)), to: 1, tone: "plain", text: "Next guest" }]} />
          {edited("checkOut") && <Before at={at(saved.checkOut)} />}
          <Grip place="top" tone="info" at={at(draft.checkOut)} badge={clock(draft.checkOut)} label="Checkout by" text={clock(draft.checkOut)} min={0} max={1439} now={minutes(draft.checkOut)} onDrag={f => put({ checkOut: toTime(f * 1440) })} onStep={n => put({ checkOut: nudge(draft.checkOut, n) })} />
        </div><Axis marks={hours} /></div>
        {ready <= 0 && <p className="policy-caution" role="alert">The next guest can check in before this one leaves. Housekeeping has no time to clean.</p>}
        <ul className="policy-rules"><Rule tone="info" name="Checkout by" changed={edited("checkOut")} note={ready > 0 ? <>Leaves <b>{length(ready)}</b> to clean the room</> : "Leaves no time to clean the room"}><Clock label="Checkout by" value={draft.checkOut} set={checkOut => put({ checkOut })} /></Rule></ul>
      </section>
      <footer className="policy-zone">{zoneOpen ? <label><span>Hotel time zone</span><input className="policy-input" list={zones} value={draft.timezone} aria-invalid={Boolean(zoneError) || undefined} onChange={event => put({ timezone: event.target.value })} /><datalist id={zones}>{Intl.supportedValuesOf("timeZone").map(zone => <option key={zone} value={zone} />)}</datalist></label>
        : <><p>All days and times follow {draft.timezone}.</p><button type="button" className="si-link" onClick={() => setZoneOpen(true)}>Change time zone</button></>}{zoneError && <p role="alert">{zoneError}</p>}</footer>
    </div>

    <div className="policy-duo">
      <section className="si-box" aria-labelledby="policy-who"><h2 id="policy-who">Who can book and check in</h2>
        <ul className="policy-rules">
          <Rule name="Minimum booking age" changed={edited("age")} note="For every new online booking"><Stepper label="Minimum booking age" value={draft.age} set={age => put({ age })} min={1} max={120} unit="years" /></Rule>
          <Rule name="Valid ID" note={row.valid_id_required ? "Required at check-in" : "Not required at check-in"} />
          {!guests && <Rule name="Guest list and age checks" note="These dates could not be loaded. Refresh the page to change them." />}
          {guests && ([["register", "Name every guest", "Check-in needs the full guest list"], ["ageFrom", "Check the main guest’s age", "Check-in needs a verified age"]] as const).map(([key, name, note]) =>
            <Rule key={key} name={name} changed={edited(key)} note={<>{note}. {!saved[key] ? "Not started." : saved[key] <= today ? `On since ${day(saved[key])}.` : `Starts ${day(saved[key])}.`}{edited(key) && !dateError(key) && saved[key] && saved[key] <= today ? ` Staff can skip it until ${day(draft[key])}.` : ""}{dateError(key) && <span className="policy-error" role="alert">{dateError(key)}</span>}</>}>
              <input className="policy-input" type="date" aria-label={`${name}, start date`} min={soonest} value={draft[key]} aria-invalid={Boolean(dateError(key)) || undefined} onChange={event => put({ [key]: event.target.value })} /></Rule>)}
        </ul></section>
      <section className="si-box" aria-labelledby="policy-tax"><h2 id="policy-tax">Tax on documents</h2>
        <ul className="policy-rules">
          <Rule name="VAT" changed={edited("vat")} note="Already inside the price"><Stepper label="VAT percent" value={draft.vat} set={vat => put({ vat })} max={100} unit="%" whole={false} /></Rule>
          <Rule name="Service charge" changed={edited("service")} note="Already inside the price"><Stepper label="Service charge percent" value={draft.service} set={service => put({ service })} max={100} unit="%" whole={false} /></Rule>
        </ul>
        <dl className="policy-bill"><div><dt>Room before tax</dt><dd>{formatPeso(bill?.netSubtotal ?? BILL)}</dd></div><div><dt>Service charge</dt><dd>{formatPeso(bill?.serviceCharge ?? 0)}</dd></div><div><dt>VAT</dt><dd>{formatPeso(bill?.vatAmount ?? 0)}</dd></div><div><dt>Guest pays</dt><dd>{formatPeso(BILL)}</dd></div></dl>
        <p className="policy-foot">Sample {formatPeso(BILL)} bill. The guest pays the same total; only the breakdown changes.</p></section>
    </div>

    {trail && <section className="si-box policy-trail" aria-labelledby="policy-past"><h2 id="policy-past">Past changes</h2><PastChanges changes={trail.map((entry, index) => ({ id: entry.id, at: entry.created_at, by: entry.actorName ?? "Unknown", reason: String(entry.after_data?.reason ?? "") || null, icon: <SlidersHorizontal size={16} />, what: whatChanged(entry, trail[index + 1]) }))} /></section>}
    <details className="si-box policy-more"><summary>Other settings on record</summary><dl>{otherSettings(row).map(item => <div key={item.key}><dt>{item.name}</dt><dd>{item.value}</dd></div>)}</dl></details>

    {changed.length > 0 && <div className="policy-bar" role="region" aria-label="Unsaved changes"><p><b>{count(changed.length, "change")}</b><span>{blocked ? "Fix the marked field first" : "Not saved yet"}</span></p>
      <button type="button" className="si-button" onClick={() => { setEdits({}); setZoneOpen(false); }}><Undo2 size={16} aria-hidden />Undo</button><button type="button" className="si-button primary" disabled={blocked} onClick={() => setReviewing(true)}>Review</button></div>}
    {reviewing && <Review saved={saved} draft={draft} fields={changed} stay={edited("full") ? { label: `Arrive ${day(arrival)}, free cancellation`, now: `Until ${freeUntil(saved)}`, after: `Until ${freeUntil(draft)}` } : undefined} close={() => setReviewing(false)} save={save} />}
    <HavenDatePickers />
  </section>;
}

/** Each record holds every rule, so only the lines that differ from the change before it are news. */
function whatChanged(entry: Change, before?: Change) {
  const lines = summarizePolicyChanges(entry.after_data ?? {}), old = new Set(before ? summarizePolicyChanges(before.after_data ?? {}) : []);
  const news = lines.filter(line => !old.has(line));
  return !before || !news.length ? "Policy saved" : news.join(". ") + ". Changed";
}

function Review({ saved, draft, fields, stay, close, save }: { saved: Rules; draft: Rules; fields: typeof FIELDS; stay?: { label: string; now: string; after: string }; close: () => void; save: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState(""), [tried, setTried] = useState(false), bad = reason.trim().length < 3;
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit() {
    setTried(true);
    if (bad) { document.getElementById("policy-reason")?.focus(); return; }
    setBusy(true); setError("");
    try { await save(reason.trim()); } catch (cause) { setError(userMessage(cause, "The change could not be confirmed. Check the values below, then try again.")); setBusy(false); }
  }
  const line = (key: string, name: string, now: string, after: string) => <tr key={key}><th scope="row">{name}</th><td>{now}</td><td><ArrowRight size={15} aria-hidden /><b>{after}</b></td></tr>;
  return <Modal isOpen onClose={() => { if (!busy) close(); }} title="Review policy changes" description="For new bookings only" className="staff-task-dialog ax-dialog hs-dialog"
    aside={<><h3>What a new guest gets</h3>{stay ? <><p>{stay.label}</p><p className="modal-aside-value modal-aside-name">{stay.after.slice(6)}</p><p>{stay.now} now.</p></>
      : <ul className="policy-after">{fields.map(field => <li key={field.key}><small>{field.name}</small><strong>{field.show(draft)}</strong></li>)}</ul>}<p>Bookings already made keep their rules.</p></>}
    footer={<div className="staff-task-actions"><button type="button" className="btn btn-soft" disabled={busy} onClick={close}>Keep editing</button><button type="submit" form="policy-form" className="btn btn-accent" disabled={busy}>{busy ? "Saving…" : `Save ${count(fields.length, "change")}`}</button></div>}>
    <form id="policy-form" className="hs-form policy-review" noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
      {error && <p role="alert">{error}</p>}
      <table><thead><tr><th scope="col">Rule</th><th scope="col">Now</th><th scope="col">After</th></tr></thead><tbody>{fields.map(field => line(field.key, field.name, field.show(saved), field.show(draft)))}</tbody></table>
      <div className="hs-field"><label htmlFor="policy-reason">Why are you changing this?</label><textarea id="policy-reason" rows={3} maxLength={500} placeholder="Example: longer notice for the summer season" value={reason} aria-invalid={tried && bad || undefined} aria-describedby={tried && bad ? "policy-reason-error" : undefined} onChange={event => setReason(event.target.value)} />{tried && bad && <span id="policy-reason-error" role="alert">Write a short reason. It is kept in the audit log.</span>}</div>
    </form></Modal>;
}
