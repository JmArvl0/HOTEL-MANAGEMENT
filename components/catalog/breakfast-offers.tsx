"use client";

import Image from "next/image";
import { useCallback, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, BedDouble, CalendarClock, Check, ChevronLeft, ChevronRight, ChevronsLeftRight, CircleAlert, Coffee, Minus, Plus, TriangleAlert } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { analyticsDay, shiftDate } from "@/lib/analytics/types";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { roomPhotoNeedsDirectUrl, roomPrimary } from "@/lib/room-images";
import type { Role } from "@/lib/types";
import { dayIndex, DAYS, guestSees, headline, hours, lostMornings, peso, plural, shortDay, weekDay, type Mode, type Offer, type RoomType, type Stay } from "./breakfast-calendar";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "./breakfast-offers.css";

const UNSURE = "We could not confirm this. Check the calendar below before trying again.";
const SOON = 21;

function RoomPhoto({ type }: { type: RoomType }) {
  const photo = roomPrimary(type.photo_urls, type.name);
  return photo ? <Image src={photo} alt="" width={108} height={92} unoptimized={roomPhotoNeedsDirectUrl(photo)} /> : <span className="breakfast-no-photo"><BedDouble size={18} aria-hidden /></span>;
}

const span = (from: number, to: number): CSSProperties => ({ gridColumn: `${from + 1} / ${to + 2}` });

/** One lane of mornings. The highlighted band is the example stay. */
function Strip({ offer, waiting, start, stay, label }: { offer?: Offer; waiting?: Offer; start: string; stay: Stay; label: string }) {
  const place = (o?: Offer) => { if (!o || o.mode === "off") return null; const a = Math.max(0, dayIndex(o.first_day, start)), b = Math.min(DAYS - 1, dayIndex(o.last_day, start)); return a > b ? null : [a, b] as const; };
  const live = place(offer), next = place(waiting);
  const empty: (readonly [number, number])[] = !live ? [[0, DAYS - 1]] : [...(live[0] ? [[0, live[0] - 1] as const] : []), ...(live[1] < DAYS - 1 ? [[live[1] + 1, DAYS - 1] as const] : [])];
  return <div className="breakfast-strip" role="img" aria-label={label}>
    <i className="breakfast-band" style={{ left: `${(stay.checkIn + 1) / DAYS * 100}%`, width: `${stay.nights / DAYS * 100}%` }} />
    <div className="breakfast-lane">
      {empty.map(([a, b]) => <span key={a} className="breakfast-none" style={span(a, b)}>{b - a > 7 && "No breakfast"}</span>)}
      {live && offer && <span className="breakfast-bar" data-mode={offer.mode} data-ends={live[1] < DAYS - 1 || undefined} style={span(...live)}>{live[1] - live[0] > 5 && headline(offer)}</span>}
    </div>
    {waiting && <div className="breakfast-lane breakfast-wait">{next && <span className="breakfast-bar" data-mode="wait" style={span(...next)}>{next[1] - next[0] > 6 && `Proposed: ${headline(waiting)}`}</span>}</div>}
  </div>;
}

function Stepper({ label, value, min, max, onChange, unit }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; unit: string }) {
  return <div className="breakfast-step" role="group" aria-label={label}>
    <button type="button" aria-label={`Fewer ${unit}s`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus size={15} aria-hidden /></button>
    <output>{plural(value, unit)}</output>
    <button type="button" aria-label={`More ${unit}s`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus size={15} aria-hidden /></button></div>;
}

/** The calendar heading doubles as a slider: drag the example stay along it. */
function Ruler({ start, stay, setStay }: { start: string; stay: Stay; setStay: (s: Stay) => void }) {
  const from = shiftDate(start, stay.checkIn);
  return <div className="breakfast-ruler">
    <div className="breakfast-dates" aria-hidden="true">{Array.from({ length: DAYS }, (_, i) => { const date = shiftDate(start, i), first = i % 7 === 0;
      return <span key={i} data-week={first || undefined} data-in={i > stay.checkIn && i <= stay.checkIn + stay.nights || undefined}>{first && <b>{shortDay(date)}</b>}<small>{Number(date.slice(-2))}</small></span>; })}</div>
    <input type="range" min={0} max={DAYS - 1 - stay.nights} value={stay.checkIn} aria-label="Move the example stay" aria-valuetext={`Check in ${weekDay(from)}, ${plural(stay.nights, "night")}`} onChange={e => setStay({ ...stay, checkIn: Number(e.target.value) })} />
    <i className="breakfast-knob" style={{ left: `${(stay.checkIn + 1) / DAYS * 100}%`, width: `${stay.nights / DAYS * 100}%` }} aria-hidden="true"><ChevronsLeftRight size={14} /></i></div>;
}

/** What the booking page shows, in the guest website's own colors. */
function GuestCard({ type, offer, start, stay, title }: { type: RoomType; offer?: Offer; start: string; stay: Stay; title: string }) {
  const [add, setAdd] = useState(true), checkIn = shiftDate(start, stay.checkIn), guests = Math.min(stay.guests, type.max_guests);
  const sees = guestSees(offer, checkIn, { ...stay, guests }), extra = sees.offered && offer!.mode === "optional" && add ? sees.total : 0, name = `bf-${title}`;
  return <section className="breakfast-guest"><h3>{title}</h3><div className="breakfast-guest-page">
    <header><RoomPhoto type={type} /><p><strong>{type.name}</strong><small>{shortDay(checkIn)} to {shortDay(shiftDate(checkIn, stay.nights))} · {plural(guests, "guest")}</small></p></header>
    {sees.offered ? <fieldset><legend>Breakfast</legend>
      {offer!.mode === "optional" && <><label><input type="radio" name={name} checked={!add} onChange={() => setAdd(false)} />Room only</label>
        <label><input type="radio" name={name} checked={add} onChange={() => setAdd(true)} /><span>Room with breakfast<b>+{peso(sees.total)}</b></span></label></>}
      {(add || offer!.mode === "included") && <p>{offer!.mode === "included" && "Included in this offer. "}{plural(guests, "guest")} × {plural(stay.nights, "morning")} at {offer!.venue || "your venue"}, {hours(offer!)}.</p>}
    </fieldset> : <p className="breakfast-guest-none">Breakfast is not shown. The guest books the room only.<small>{sees.why}</small></p>}
    <footer><span>Estimated total</span><strong>{peso(type.base_rate * stay.nights + extra)}</strong></footer></div></section>;
}

function Impact({ live, after, today }: { live?: Offer; after: Offer; today: string }) {
  const lost = lostMornings(live, after, today);
  if (after.mode === "off" && !lost) return <p className="breakfast-impact" data-tone="good"><Check size={18} aria-hidden /><span><strong>Nothing changes for guests.</strong> This room type has no breakfast today.</span></p>;
  if (!lost) return <p className="breakfast-impact" data-tone="good"><Check size={18} aria-hidden /><span><strong>No morning is left without breakfast.</strong> It starts for new bookings as soon as you publish.</span></p>;
  const range = lost.count === 1 ? shortDay(lost.from) : `${shortDay(lost.from)} to ${shortDay(lost.to)}`;
  return <p className="breakfast-impact" data-tone="warn"><TriangleAlert size={18} aria-hidden /><span>{lost.kind === "off" ? <><strong>New bookings lose breakfast right away.</strong> Today’s offer runs to {shortDay(lost.to)}.</>
    : lost.kind === "gap" ? <><strong>{plural(lost.count, "morning")} would have no breakfast: {range}.</strong> Publishing replaces today’s offer at once, but this one starts {shortDay(after.first_day)}.</>
    : <><strong>Breakfast would end sooner.</strong> {plural(lost.count, "morning")} covered today would not be: {range}.</>}</span></p>;
}

type Draft = { types: string[]; mode: Mode; price: string; first: string; last: string; start: string; end: string; venue: string; declines?: string };
type Task = { kind: "review"; offer: Offer } | { kind: "edit"; typeId: string; draft: Draft; title: string } | null;

async function post(body: object) {
  const response = await fetchPublic("/api/catalog/breakfast", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), result = await readResponse(response);
  if (!response.ok) throw new Error(result.error);
  return result as { id?: string };
}

/** Breakfast for every room type on one calendar. A Manager proposes; the Owner or an Admin publishes. */
export function BreakfastOffers({ role, rooms }: { role: Role; rooms: RoomType[] }) {
  const [offers, setOffers] = useState<Offer[] | null>(null), [failed, setFailed] = useState(false), [off, setOff] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/catalog/breakfast", { cache: "no-store", signal }), body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok || !Array.isArray(body.offers)) throw new Error("Breakfast offers unavailable");
      setOffers(body.enabled ? body.offers : null); setFailed(false); setOff(!body.enabled);
    } catch { if (!signal?.aborted) setFailed(true); }
  }, []);
  useInitialLoad(load);
  if (offers) return <Board offers={offers} rooms={rooms} canPublish={role !== "manager"} stale={failed} reload={load} />;
  if (off) return <p className="si-box si-empty">Breakfast booking is turned off for this hotel system.</p>;
  return failed ? <div className="si-box si-empty" role="alert"><p>Breakfast offers could not be loaded.</p><button type="button" className="si-button" onClick={() => void load()}>Try again</button></div>
    : <p className="si-box si-empty" role="status">Loading breakfast offers…</p>;
}

function Board({ offers, rooms: roomTypes, canPublish, stale, reload }: { offers: Offer[]; rooms: RoomType[]; canPublish: boolean; stale: boolean; reload: () => Promise<void> }) {
  const today = analyticsDay(new Date()), tomorrow = shiftDate(today, 1);
  const [page, setPage] = useState(0), [task, setTask] = useState<Task>(null), [said, setSaid] = useState("");
  const [stay, setStay] = useState<Stay>({ checkIn: 8, nights: 2, guests: 2 });
  const start = shiftDate(today, page * DAYS), checkIn = shiftDate(start, stay.checkIn);
  const of = (id: string, status: Offer["status"]) => offers.find(o => o.room_type_id === id && o.status === status);
  const typeOf = (id: string) => roomTypes.find(t => t.id === id)!;
  const say = async (text: string) => { await reload(); setSaid(text); setTask(null); };

  const draftFrom = (id: string, base?: Offer, change: Partial<Draft> = {}): Draft => ({ types: [id], mode: base?.mode ?? "optional", price: base?.price_minor ? String(base.price_minor / 100) : "", first: tomorrow, last: base && base.last_day > shiftDate(today, 30) ? base.last_day : shiftDate(today, 90),
    start: (base?.service_start ?? "06:30").slice(0, 5), end: (base?.service_end ?? "10:00").slice(0, 5), venue: base?.venue ?? offers.find(o => o.mode !== "off")?.venue ?? "", ...change });
  const edit = (id: string) => setTask({ kind: "edit", typeId: id, title: `${of(id, "published") ? "Change" : "Set up"} breakfast`, draft: draftFrom(id, of(id, "published")) });
  const decide = async (offer: Offer, publish: boolean) => {
    try { await post({ action: "decide", offerId: offer.id, publish }); } catch (cause) { await reload(); throw cause; }
    await say(publish ? `Published. New ${typeOf(offer.room_type_id).name} bookings follow the new offer.` : `Declined. ${typeOf(offer.room_type_id).name} stays as it is today.`);
  };
  /** One room type at a time, as the server keeps one proposal each. Whatever was saved stays saved, and is named if a later step fails. */
  const save = async (draft: Draft, publish: boolean) => {
    const none = draft.mode === "off", offer = { mode: draft.mode, priceMinor: draft.mode === "optional" ? Math.round(Number(draft.price) * 100) : 0, firstDay: none ? tomorrow : draft.first, lastDay: none ? shiftDate(tomorrow, 365) : draft.last,
      start: none ? "06:30" : draft.start, end: none ? "10:00" : draft.end, venue: none ? "None" : draft.venue.trim() };
    const published: string[] = [], waiting: string[] = [], names = (ids: string[]) => ids.map(id => typeOf(id).name).join(" and ");
    let failure: unknown;
    try {
      if (draft.declines) await post({ action: "decide", offerId: draft.declines, publish: false });
      for (const id of draft.types) {
        const made = await post({ action: "propose", roomTypeId: id, offer });
        if (publish && made.id) { waiting.push(id); await post({ action: "decide", offerId: made.id, publish: true }); waiting.pop(); published.push(id); }
        else waiting.push(id);
      }
    } catch (cause) { failure = cause; }
    const done = [published.length ? `Published for ${names(published)}. Existing bookings keep what they have.` : "", waiting.length ? `Saved for review for ${names(waiting)}. Guests see no change yet.` : ""].filter(Boolean).join(" ");
    if (!failure) return say(done);
    if (done) { await say(`${done} The rest was not saved: ${userMessage(failure, UNSURE)}`); return; }
    await reload();
    throw failure;
  };

  const waiting = roomTypes.flatMap(t => of(t.id, "pending") ?? []);
  const ending = roomTypes.flatMap(t => { const o = of(t.id, "published"); return o && o.mode !== "off" && !of(t.id, "pending") && dayIndex(o.last_day, today) < SOON ? [o] : []; });

  return <section className="breakfast breakfast-calendar" aria-label="Breakfast">
    {stale && <div className="breakfast-impact" data-tone="warn" role="alert"><TriangleAlert size={18} aria-hidden /><span>The latest offers could not be loaded. <button type="button" className="breakfast-link" onClick={() => void reload()}>Try again</button></span></div>}
    <p role="status" className="breakfast-said" hidden={!said}>{said && <><Check size={17} aria-hidden />{said}</>}</p>

    {waiting.length + ending.length > 0 && <ul className="breakfast-todo" aria-label="Needs you">
      {waiting.map(o => { const live = of(o.room_type_id, "published"), gap = lostMornings(live, o, today); return <li key={o.id}><span className="breakfast-icon"><Coffee size={20} aria-hidden /></span>
        <div><strong>{typeOf(o.room_type_id).name}: {headline(o).toLowerCase()} from {shortDay(o.first_day)}</strong><small>{gap ? `Leaves ${plural(gap.count, "morning")} without breakfast` : live ? `Replaces ${headline(live).toLowerCase()}` : "First breakfast offer for this room type"}</small></div>
        <button className="si-button primary" onClick={() => setTask({ kind: "review", offer: o })}>Review<span className="breakfast-sr"> {typeOf(o.room_type_id).name}</span></button></li>; })}
      {ending.map(o => <li key={o.id}><span className="breakfast-icon" data-tone="warn"><CalendarClock size={20} aria-hidden /></span>
        <div><strong>{typeOf(o.room_type_id).name}: breakfast ends {shortDay(o.last_day)}</strong><small>Nothing is planned after that</small></div>
        <button className="si-button" onClick={() => setTask({ kind: "edit", typeId: o.room_type_id, title: "Extend breakfast", draft: draftFrom(o.room_type_id, o, { last: shiftDate(tomorrow, 90) }) })}>Extend<span className="breakfast-sr"> {typeOf(o.room_type_id).name}</span></button></li>)}
    </ul>}

    <section className="si-box breakfast-board" aria-labelledby="breakfast-board-title">
      <header><div><h2 id="breakfast-board-title">Try a stay</h2><p aria-live="polite">Check in {weekDay(checkIn)}, leave {weekDay(shiftDate(checkIn, stay.nights))}</p></div>
        <div className="breakfast-controls"><Stepper label="Nights" unit="night" min={1} max={7} value={stay.nights} onChange={nights => setStay({ ...stay, nights, checkIn: Math.min(stay.checkIn, DAYS - 1 - nights) })} />
          <Stepper label="Guests" unit="guest" min={1} max={Math.max(1, ...roomTypes.map(t => t.max_guests))} value={stay.guests} onChange={guests => setStay({ ...stay, guests })} />
          <div className="breakfast-calendars"><button type="button" aria-label="Earlier four weeks" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft size={18} aria-hidden /></button><button type="button" aria-label="Later four weeks" disabled={page > 2} onClick={() => setPage(page + 1)}><ChevronRight size={18} aria-hidden /></button></div></div></header>
      <div className="breakfast-row breakfast-head"><span>Room type</span><Ruler start={start} stay={stay} setStay={setStay} /><span>This guest gets</span></div>
      <ul>{roomTypes.map(type => { const live = of(type.id, "published"), next = of(type.id, "pending"), guests = Math.min(stay.guests, type.max_guests), sees = guestSees(live, checkIn, { ...stay, guests });
        const inWords = `${type.name}: ${headline(live)}${live && live.mode !== "off" ? `, ${shortDay(live.first_day)} to ${shortDay(live.last_day)}` : ""}${next ? `. Proposed: ${headline(next)} from ${shortDay(next.first_day)}` : ""}`;
        return <li key={type.id} className="breakfast-row">
          <div className="breakfast-room"><RoomPhoto type={type} /><div><strong>{type.name}</strong><small>{live && live.mode !== "off" ? <>{live.venue}<br />{hours(live)}</> : "No offer today"}</small></div></div>
          <Strip offer={live} waiting={next} start={start} stay={stay} label={inWords} />
          <div className="breakfast-gets" data-none={!sees.offered || undefined}><p><strong>{!sees.offered ? "Room only" : live!.mode === "included" ? "Included" : `+${peso(sees.total)}`}</strong><small>{!sees.offered ? sees.why : `${plural(guests, "guest")}, ${plural(stay.nights, "morning")}`}</small></p>
            <button className="si-button" onClick={() => next ? setTask({ kind: "review", offer: next }) : edit(type.id)}>{next ? "Review" : live ? "Change" : "Set up"}<span className="breakfast-sr"> {type.name}</span></button></div></li>; })}</ul>
      <footer><span><i data-mode="optional" />Paid extra</span><span><i data-mode="included" />Included</span><span><i data-mode="wait" />Proposed</span><p>Guests see breakfast only when the offer covers every morning of their stay.</p></footer>
    </section>
    <p className="breakfast-keep">Bookings keep the offer saved with their stay, even after you change it here.</p>
    {task?.kind === "review" && <Review key={task.offer.id} offer={task.offer} live={of(task.offer.room_type_id, "published")} type={typeOf(task.offer.room_type_id)} today={today} stay={page ? { ...stay, checkIn: 8 } : stay} onClose={() => setTask(null)} onDecide={canPublish ? decide : undefined}
      onFix={() => setTask({ kind: "edit", typeId: task.offer.room_type_id, title: "Fix the dates", draft: draftFrom(task.offer.room_type_id, task.offer, { first: tomorrow, last: task.offer.last_day, declines: task.offer.id }) })} />}
    {task?.kind === "edit" && <Editor title={task.title} initial={task.draft} offers={offers} rooms={roomTypes} canPublish={canPublish} today={today} stay={page ? { ...stay, checkIn: 8 } : stay} onClose={() => setTask(null)} onSave={save} />}
  </section>;
}

/** Runs one save from a dialog, and keeps the dialog open with the reason when it fails. */
function useSaving() {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(""); try { await work(); } catch (cause) { setError(userMessage(cause, UNSURE)); setBusy(false); } };
  return [run, busy, error] as const;
}

function Review({ offer, live, type, today, stay: initial, onClose, onDecide, onFix }: { offer: Offer; live?: Offer; type: RoomType; today: string; stay: Stay; onClose: () => void; onDecide?: (o: Offer, publish: boolean) => Promise<void>; onFix: () => void }) {
  const [stay, setStay] = useState(initial), [run, busy, error] = useSaving(), gap = lostMornings(live, offer, today)?.kind === "gap", checkIn = shiftDate(today, stay.checkIn);
  const facts = (o?: Offer) => o && o.mode !== "off" ? <><strong>{headline(o)}</strong><small>{shortDay(o.first_day)} to {shortDay(o.last_day)}<br />{hours(o)}<br />{o.venue}</small></> : <strong>No breakfast</strong>;
  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={`${type.name} breakfast`} description="Compare today's offer with the proposal" headerVariant="plain" className="staff-task-dialog breakfast-dialog"
    footer={<div className="staff-task-actions">{onDecide ? <><button type="button" className="btn btn-soft" disabled={busy} onClick={() => run(() => onDecide(offer, false))}>Decline</button>{gap && <button type="button" className="btn btn-soft" disabled={busy} onClick={onFix}>Fix the dates</button>}<button type="button" className="btn btn-accent" disabled={busy} onClick={() => run(() => onDecide(offer, true))}>{busy ? "Saving…" : gap ? "Publish anyway" : "Publish offer"}</button></>
      : <button type="button" className="btn btn-accent" onClick={onClose}>Close</button>}</div>}>
    <div className="breakfast breakfast-sheet">{error && <p className="breakfast-failed" role="alert"><CircleAlert size={16} aria-hidden />{error}</p>}
      {!onDecide && <p className="breakfast-keep">Waiting for the Owner or an Admin to publish it.</p>}<Impact today={today} live={live} after={offer} />
      <div className="breakfast-compare"><div className="breakfast-row breakfast-head"><span /><Ruler start={today} stay={stay} setStay={setStay} /></div>
        <div className="breakfast-row"><div className="breakfast-facts"><span>Now</span>{facts(live)}</div><Strip offer={live} start={today} stay={stay} label={`Now: ${headline(live)}`} /></div>
        <div className="breakfast-row"><div className="breakfast-facts"><span>After</span>{facts(offer)}</div><Strip offer={offer} start={today} stay={stay} label={`After: ${headline(offer)}`} /></div></div>
      <h4>What a guest sees while booking <span aria-live="polite">Check in {weekDay(checkIn)}, {plural(stay.nights, "night")}</span></h4>
      <div className="breakfast-pair"><GuestCard title="Now" type={type} offer={live} start={today} stay={stay} /><ArrowRight size={20} aria-hidden /><GuestCard title="After" type={type} offer={offer} start={today} stay={stay} /></div></div></Modal>;
}

function Editor({ title, initial, offers, rooms: roomTypes, canPublish, today, stay, onClose, onSave }: { rooms: RoomType[]; canPublish: boolean; title: string; initial: Draft; offers: Offer[]; today: string; stay: Stay; onClose: () => void; onSave: (d: Draft, publish: boolean) => Promise<void> }) {
  const [d, setDraft] = useState(initial), [tried, setTried] = useState(false), [run, busy, error] = useSaving(), form = useRef<HTMLFormElement>(null);
  const set = (change: Partial<Draft>) => setDraft({ ...d, ...change });
  const type = roomTypes.find(t => t.id === d.types[0])!, live = offers.find(o => o.room_type_id === type.id && o.status === "published"), off = d.mode === "off";
  const errors = { price: d.mode === "optional" && !(Number(d.price) > 0 && Number(d.price) <= 100000) ? "Enter a price from ₱0.01 to ₱100,000." : "", dates: !off && !(d.first && d.last && d.first <= d.last) ? "The last morning must be on or after the first." : "",
    hours: !off && !(d.start && d.end && d.start < d.end) ? "Closing time must be after opening time." : "", venue: !off && !d.venue.trim() ? "Tell guests where to go." : "" };
  const preview: Offer = { id: "draft", room_type_id: type.id, status: "pending", mode: d.mode, price_minor: Math.round((Number(d.price) || 0) * 100), first_day: d.first || today, last_day: d.last || today, service_start: d.start || "06:30", service_end: d.end || "10:00", venue: d.venue };
  const submit = (publish: boolean) => { if (Object.values(errors).some(Boolean)) { setTried(true); requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus()); return; } void run(() => onSave(d, publish)); };
  const wrong = (key: keyof typeof errors) => tried && errors[key] ? <em role="alert"><CircleAlert size={14} aria-hidden />{errors[key]}</em> : null, bad = (key: keyof typeof errors) => tried && !!errors[key] || undefined;
  const others = roomTypes.filter(t => t.id !== type.id);
  return <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={title} description={type.name} headerVariant="plain" className="staff-task-dialog breakfast-dialog"
    footer={<div className="staff-task-actions"><button type="button" className="btn btn-soft breakfast-cancel" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className={canPublish ? "btn btn-soft" : "btn btn-accent"} disabled={busy} onClick={() => submit(false)}>{busy && !canPublish ? "Saving…" : "Save for review"}</button>{canPublish && <button type="button" className="btn btn-accent" disabled={busy} onClick={() => submit(true)}>{busy ? "Saving…" : "Publish now"}</button>}</div>}>
    <div className="breakfast breakfast-sheet breakfast-editor"><form ref={form} onSubmit={e => { e.preventDefault(); submit(false); }}>
      {error && <p className="breakfast-failed" role="alert"><CircleAlert size={16} aria-hidden />{error}</p>}
      <fieldset className="breakfast-modes"><legend>What do guests get?</legend>{([["optional", "Paid extra", "Guests choose it"], ["included", "Included", "Part of the rate"], ["off", "None", "Room only"]] as const).map(([mode, name, hint]) =>
        <label key={mode}><input type="radio" name="bf-mode" checked={d.mode === mode} onChange={() => set({ mode })} /><span><strong>{name}</strong><small>{hint}</small></span></label>)}</fieldset>
      {d.mode === "optional" && <label className="breakfast-price">Price for each guest, each morning<span><i>₱</i><input inputMode="decimal" value={d.price} aria-invalid={bad("price")} onChange={e => set({ price: e.target.value.replace(/[^\d.]/g, "") })} /></span>{wrong("price")}</label>}
      {!off && <><div className="breakfast-two"><label>First morning<input type="date" value={d.first} aria-invalid={bad("dates")} onChange={e => set({ first: e.target.value })} /></label><label>Last morning<input type="date" value={d.last} aria-invalid={bad("dates")} onChange={e => set({ last: e.target.value })} /></label>
        <div className="breakfast-quick" role="group" aria-label="Last morning shortcuts">{[["1 month", 30], ["3 months", 90], ["6 months", 180]].map(([name, days]) => { const last = shiftDate(d.first || today, days as number); return <button type="button" key={name} aria-pressed={d.last === last} onClick={() => set({ last })}>{name}</button>; })}</div>{wrong("dates")}</div>
        <div className="breakfast-two"><label>Opens<input type="time" value={d.start} aria-invalid={bad("hours")} onChange={e => set({ start: e.target.value })} /></label><label>Closes<input type="time" value={d.end} aria-invalid={bad("hours")} onChange={e => set({ end: e.target.value })} /></label>{wrong("hours")}</div>
        <label>Where<input maxLength={100} list="breakfast-venues" value={d.venue} aria-invalid={bad("venue")} onChange={e => set({ venue: e.target.value })} />{wrong("venue")}<datalist id="breakfast-venues">{[...new Set(offers.filter(o => o.mode !== "off").map(o => o.venue))].map(v => <option key={v} value={v} />)}</datalist></label></>}
      {others.length > 0 && <fieldset className="breakfast-also"><legend>Use the same for</legend>{others.map(t => { const busy = offers.some(o => o.room_type_id === t.id && o.status === "pending"); return <label key={t.id}><input type="checkbox" disabled={busy} checked={d.types.includes(t.id)} onChange={e => set({ types: e.target.checked ? [...d.types, t.id] : d.types.filter(id => id !== t.id) })} /><span>{t.name}{busy && <small>Proposal waiting</small>}</span></label>; })}</fieldset>}</form>
      <aside><Impact today={today} live={live} after={preview} /><GuestCard title="What a guest sees" type={type} offer={preview} start={today} stay={stay} /></aside></div></Modal>;
}
