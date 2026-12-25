"use client";

import { BedDouble, Check } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { z } from "zod";
import type { AvailableRoomType } from "@/lib/booking";
import type { BookingDraft } from "@/lib/ai/booking-words";
import { AI_SAVED_EVENT, fetchPublic, readResponse } from "@/lib/client-errors";
import { formatPeso, formatStayDate } from "@/lib/format";
import { nightCount } from "@/lib/group-booking";
import { isCalendarDate, normalizePhone } from "@/lib/input-validation";
import { stayBlockMessage } from "@/lib/stay-rules";
import { createStaffBooking, findStaffBooking } from "@/lib/staff-booking-client";

const ENDPOINT = "/api/front-desk/reservations";
const NEW_GUEST = "new";
const validEmail = (value: string | null | undefined) => z.string().email().safeParse(value?.trim()).success;

/** Kept by the conversation, not by the card, so closing HAVEN AI never forgets a booking that was sent. */
export interface BookingState {
  draft: BookingDraft;
  /** A saved profile, "new", or null when the person has not chosen. */
  guest: string | null;
  editing: boolean;
  /** Book the room type and choose the room number later. */
  roomLater: boolean;
  step: "open" | "saving" | "unsure" | "done" | "closed";
  problem: string;
  attempt: { signature: string; key: string } | null;
  result: { confirmation: string; name: string; room: string | null; roomProblem: string } | null;
}
export const newBooking = (draft: BookingDraft): BookingState => ({ draft, guest: null, editing: !draft.name || !draft.room, roomLater: false, step: "open", problem: "", attempt: null, result: null });

type Guest = { id: string; name: string; email: string | null; phone: string | null };
type RoomCheck = { roomType: string | null; problem: string | null; others: string[]; type?: AvailableRoomType };
type Loaded<T> = { key: string; data: T | null };

/** Reads after a short pause in typing. A failed read is null, never an empty answer. An older answer whose key starts with `keep` stays while a new one loads. */
function useLookup<T>(key: string, load: (signal: AbortSignal) => Promise<T>, keep?: string): T | null | undefined {
  const [loaded, setLoaded] = useState<Loaded<T>>();
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      let data: T | null = null;
      try { data = await load(controller.signal); } catch { /* shown as "could not be checked" */ }
      if (!controller.signal.aborted) setLoaded({ key, data });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
    // `load` only uses what is in the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return key && loaded && (loaded.key === key || (keep && loaded.key.startsWith(keep))) ? loaded.data : undefined;
}
async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetchPublic(url, { signal, cache: "no-store" }), body = await readResponse(response);
  if (!response.ok) throw new Error("Not read.");
  return body.data as T;
}

/** A booking filled from the person's own words. They see the guest, room, dates and total, and nothing is saved until they confirm. */
export function BookingCard({ state, today, onChange, onLoaded, bookings, onOpenBookings }: { state: BookingState; today: string; onChange: (change: Partial<BookingState>) => void; /** The card grew because the guest and the room were read. */ onLoaded: () => void; /** The name of the bookings page. */ bookings: string; onOpenBookings: () => void }) {
  const { draft, step, result } = state, id = useId();
  const name = draft.name.trim(), room = draft.room.trim();
  const [retry, setRetry] = useState(0);
  const datesOk = isCalendarDate(draft.checkIn) && isCalendarDate(draft.checkOut) && draft.checkIn >= today && draft.checkOut > draft.checkIn;
  const open = step !== "done" && step !== "closed";

  // An email also finds a guest saved under another name, because HAVEN never makes a second profile for it.
  const searches = [name, validEmail(draft.email) ? draft.email.trim() : ""].filter(text => text.length > 1);
  const guests = useLookup(open && name.length > 1 ? [...searches, retry].join("|") : "", async signal => {
    const found = (await Promise.all(searches.map(text => read<Guest[]>(`/api/front-desk/guests?query=${encodeURIComponent(text)}`, signal)))).flat();
    return [...new Map(found.map(guest => [guest.id, guest])).values()];
  }, `${name}|`);
  const check = useLookup(open && room && datesOk && draft.guests > 0 ? [room, draft.checkIn, draft.checkOut, draft.guests, retry].join(":") : "", async (signal): Promise<RoomCheck> => {
    const stay = { checkIn: draft.checkIn, checkOut: draft.checkOut };
    const [found, types] = await Promise.all([
      read<RoomCheck>(`/api/front-desk/booking-room?${new URLSearchParams({ room, ...stay })}`, signal),
      read<AvailableRoomType[]>(`/api/front-desk/availability?${new URLSearchParams({ ...stay, guests: String(draft.guests) })}`, signal),
    ]);
    return { ...found, type: types.find(type => type.name === found.roomType) };
  });

  const loaded = open && guests !== undefined && check !== undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (loaded && !state.editing) onLoaded(); }, [loaded]);

  if (step === "closed") return <p role="status">Not booked.</p>;
  if (step === "done" && result) return <div className="ab-confirm" role="status">
    <b><Check size={18} aria-hidden="true" />Booked for {result.name}</b>
    <dl><div><dt>Confirmation</dt><dd>{result.confirmation}</dd></div><div><dt>Room</dt><dd>{result.room ?? "Not chosen yet"}</dd></div></dl>
    {result.roomProblem ? <p role="alert">{result.roomProblem}</p> : null}
    <p>Payment, ID and check-in are done in {bookings}.</p>
    <div className="ab-actions"><button type="button" className="ab-main" onClick={onOpenBookings}>Open {bookings}</button></div></div>;

  const exact = guests?.filter(guest => guest.name.trim().toLowerCase() === name.toLowerCase()) ?? [];
  const picked = state.guest ?? (guests?.length === 0 ? NEW_GUEST : exact.length === 1 && guests?.length === 1 ? exact[0].id : null);
  const profile = guests?.find(guest => guest.id === picked), isNew = picked === NEW_GUEST;
  const asksEmail = isNew || Boolean(profile && !validEmail(profile.email)), asksPhone = isNew || Boolean(profile && !normalizePhone(profile.phone ?? ""));
  const contactOk = (!asksEmail || validEmail(draft.email)) && (!asksPhone || Boolean(normalizePhone(draft.phone)));

  const type = check?.type, nights = datesOk ? Math.round((Date.parse(draft.checkOut) - Date.parse(draft.checkIn)) / 86_400_000) : 0;
  const cannot = !datesOk ? draft.checkIn < today ? "Check-in must be today or later." : "Check-out must be after check-in."
    : draft.guests < 1 ? "Enter 1 to 20 guests."
    : !room ? "" : check === null ? "The room could not be checked." : !check ? ""
    : !check.roomType ? check.problem ?? "" : !type ? `${check.roomType} cannot be booked for ${draft.guests} ${draft.guests === 1 ? "guest" : "guests"}.`
    : type.availableUnits < 1 ? `${type.name} is fully booked for these dates.` : "";
  const roomProblem = !cannot && !state.roomLater ? check?.problem ?? "" : "";
  const locked = step !== "open";
  const ready = !cannot && !roomProblem && Boolean(type) && Boolean(profile || (isNew && name.length > 1)) && contactOk;
  const edit = (change: Partial<BookingDraft>) => onChange({ draft: { ...draft, ...change }, problem: "", ...("name" in change ? { guest: null } : {}), ...("room" in change ? { roomLater: false } : {}) });

  async function finish(row: Record<string, unknown>) {
    const booked = { confirmation: String(row.confirmation_number), name: typeof row.guest_name === "string" ? row.guest_name : profile?.name ?? name };
    let problem = "";
    if (!state.roomLater) {
      const response = await fetchPublic(`${ENDPOINT}/${encodeURIComponent(String(row.reservation_id))}/assign`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ room, reason: "Chosen when booking in HAVEN AI" }) });
      if (!response.ok) problem = `The booking is saved, but room ${room} was not set. ${(await readResponse(response)).error ?? ""} Choose the room in ${bookings}.`;
    }
    onChange({ step: "done", result: { ...booked, room: problem || state.roomLater ? null : room, roomProblem: problem }, problem: "" });
    window.dispatchEvent(new Event(AI_SAVED_EVENT));
  }
  async function confirm() {
    if (step === "saving") return;
    if (step === "unsure" && state.attempt) {
      onChange({ step: "saving", problem: "" });
      const found = await findStaffBooking(ENDPOINT, state.attempt.key);
      if (found.state === "saved") return finish(found.row);
      return onChange({ step: found.state === "none" ? "open" : "unsure", problem: found.problem });
    }
    if (!ready || !type) return;
    const payload = {
      guestId: profile?.id, guestName: profile ? "" : name, email: asksEmail ? draft.email.trim() : "", phone: profile ? "" : draft.phone.trim(), stayPhone: profile && asksPhone ? draft.phone.trim() : undefined,
      roomType: type.name, quotedTotal: type.subtotal, guests: draft.guests, checkIn: draft.checkIn, checkOut: draft.checkOut,
      source: draft.byPhone ? "Phone" : draft.checkIn === today ? "Walk-In" : "Front Desk",
    };
    const signature = JSON.stringify(payload), attempt = state.attempt?.signature === signature ? state.attempt : { signature, key: crypto.randomUUID() };
    onChange({ step: "saving", problem: "", attempt });
    const outcome = await createStaffBooking(ENDPOINT, payload, attempt.key);
    if (outcome.state === "saved") return finish(outcome.row);
    onChange({ step: outcome.state === "unknown" ? "unsure" : "open", problem: outcome.problem });
    // The price, the rooms or the profile changed, so read them again.
    if (outcome.state === "rejected") setRetry(count => count + 1);
  }

  const chooseGuest = guests && guests.length > 0 && !(profile && state.guest === null);
  return <div className="ab-confirm" role="group" aria-labelledby={id}>
    <b id={id}><BedDouble size={18} aria-hidden="true" />{state.editing ? "New booking" : "Book this guest?"}</b>
    {state.editing ? <div className="ab-fields">
      <label data-wide>Guest name<input value={draft.name} maxLength={120} autoComplete="off" disabled={locked} onChange={event => edit({ name: event.target.value })} /></label>
      <label>Room number<input value={draft.room} maxLength={20} autoComplete="off" disabled={locked} onChange={event => edit({ room: event.target.value })} /></label>
      <label>Guests<input type="number" min={1} max={20} value={draft.guests || ""} disabled={locked} onChange={event => edit({ guests: Math.min(20, Math.max(0, Math.trunc(Number(event.target.value)))) })} /></label>
      <label>Check-in<input type="date" min={today} value={draft.checkIn} disabled={locked} onChange={event => edit({ checkIn: event.target.value })} /></label>
      <label>Check-out<input type="date" min={draft.checkIn} value={draft.checkOut} disabled={locked} onChange={event => edit({ checkOut: event.target.value })} /></label></div>
    : <dl>
      <div><dt>Guest</dt><dd>{profile?.name ?? name}{profile && !chooseGuest && <small>{profile.email ?? profile.phone}</small>}{isNew && <small>New guest</small>}</dd></div>
      <div><dt>Room</dt><dd>{state.roomLater ? "Choose later" : room}{check?.roomType && <small>{check.roomType}</small>}</dd></div>
      <div><dt>Stay</dt><dd>{datesOk ? `${formatStayDate(draft.checkIn)} to ${formatStayDate(draft.checkOut)}` : "Check the dates"}<small>{nights > 0 && `${nightCount(nights)}, `}{draft.guests} {draft.guests === 1 ? "guest" : "guests"}</small></dd></div></dl>}
    {chooseGuest && <fieldset disabled={locked} className="ab-guests"><legend>Which guest?</legend>
      {guests.map(guest => <label key={guest.id}><input type="radio" name={id} checked={picked === guest.id} onChange={() => onChange({ guest: guest.id })} /><span>{guest.name}<small>{[guest.email, guest.phone].filter(Boolean).join(", ") || "No contact saved"}</small></span></label>)}
      <label><input type="radio" name={id} checked={isNew} onChange={() => onChange({ guest: NEW_GUEST })} /><span>New guest</span></label></fieldset>}
    {guests === null && <p role="alert">Guests could not be checked. <button type="button" className="ab-text" onClick={() => setRetry(count => count + 1)}>Try again</button></p>}
    {(asksEmail || asksPhone) && <div className="ab-fields">
      {asksEmail && <label data-wide>Email<input type="email" value={draft.email} maxLength={200} autoComplete="off" disabled={locked} onChange={event => edit({ email: event.target.value })} /></label>}
      {asksPhone && <label data-wide>Phone<input type="tel" value={draft.phone} maxLength={40} autoComplete="off" disabled={locked} onChange={event => edit({ phone: event.target.value })} /></label>}</div>}
    {cannot && <p role="alert">{cannot} {check === null && datesOk && <button type="button" className="ab-text" onClick={() => setRetry(count => count + 1)}>Try again</button>}</p>}
    {roomProblem && <><p role="alert">{roomProblem} {check!.others.length > 0 ? "These rooms are ready:" : "No other room of this type is ready."}</p>
      <div className="ab-actions">{check!.others.map(other => <button key={other} type="button" disabled={locked} onClick={() => edit({ room: other })}>Room {other}</button>)}
        <button type="button" disabled={locked} onClick={() => onChange({ roomLater: true })}>Choose room later</button></div></>}
    {type?.stayBlock && !cannot && <p role="note">{stayBlockMessage(type.stayBlock)}</p>}
    <p className="ab-total"><span>Total</span><strong>{type && !cannot ? formatPeso(type.subtotal) : room && datesOk && check === undefined ? "Checking" : "Not ready"}</strong></p>
    {state.problem && <p role="alert">{state.problem}</p>}
    <div className="ab-actions">
      <button type="button" className="ab-main" disabled={step === "saving" || (step === "open" && !ready)} onClick={() => void confirm()}>{step === "saving" ? "Booking" : step === "unsure" ? "Check booking" : "Confirm booking"}</button>
      {!state.editing && step === "open" && <button type="button" onClick={() => onChange({ editing: true })}>Change</button>}
      {step === "open" && <button type="button" onClick={() => onChange({ step: "closed" })}>Cancel</button>}</div></div>;
}
