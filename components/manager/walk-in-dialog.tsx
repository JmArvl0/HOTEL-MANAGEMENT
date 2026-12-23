"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarDays, Check, Search, UserPlus } from "lucide-react";
import { z } from "zod";
import { DeskSheet } from "@/components/front-desk/desk-finance";
import { MobileNumberField, type MobileNumberDraft } from "@/components/ui/mobile-number-field";
import { BookingReview, ContactInput, GuestIdentity, PartySize, RoomChoices, SeveralRooms } from "./staff-booking-parts";
import { plannedRooms, useSeveralDeskRooms } from "./use-several-desk-rooms";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { BOOKING_QUOTE_CHANGED_MESSAGE } from "@/lib/error-messages";
import { formatPeso } from "@/lib/format";
import { nightCount, roomCount, sumPesos } from "@/lib/group-booking";
import { isCalendarDate, normalizePhone } from "@/lib/input-validation";
import type { AvailableRoomType } from "@/lib/booking";
import { stayBlockMessage } from "@/lib/stay-rules";
import styles from "./staff-booking-dialog.module.css";

export type BookingSource = "Walk-In" | "Front Desk" | "Phone";
export type BookingGuest = { id: string; name: string; email: string | null; phone: string | null };
export type CreatedBooking = { id: string; guest_name: string; total: number; confirmation_number: string; source: BookingSource; rooms: number };

const steps = ["Guest", "Stay & room", "Review"];
const formId = "front-desk-booking-form";
const nextDay = (date: string) => new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
const stayDates = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const email = z.string().email();

type Lookup = { query: string; guests: BookingGuest[]; error?: string };
type Quote = { key: string; rooms: AvailableRoomType[]; error?: string };
type BookingIssue = string | { stayKey: string; roomId: string; oldTotal: number };

function bookingMessage(issue: BookingIssue, stayKey: string, quote: Quote | null) {
  if (typeof issue === "string") return issue;
  if (stayKey !== issue.stayKey) return "";
  const updated = quote?.rooms.find(type => type.id === issue.roomId);
  if (!updated || updated.subtotal === issue.oldTotal) return BOOKING_QUOTE_CHANGED_MESSAGE;
  return `The ${updated.name} total changed from ${formatPeso(issue.oldTotal)} to ${formatPeso(updated.subtotal)}. Please select a room type again.`;
}
type DraftGuest = { name: string; email: string; phone: string };

export default function WalkInDialog({ hotelToday, initialSource = "Walk-In", initialGuest, onClose, onCreated, onReviewBookings }: {
  hotelToday: string;
  initialSource?: BookingSource;
  initialGuest?: BookingGuest;
  onClose: () => void;
  onCreated: (reservation: CreatedBooking) => void;
  onReviewBookings?: () => void;
}) {
  const walkIn = initialSource === "Walk-In";
  const [source, setSource] = useState(initialSource);
  const [step, setStep] = useState(0);
  const [selectedGuest, setSelectedGuest] = useState<BookingGuest | null>(initialGuest ?? null);
  const [newGuest, setNewGuest] = useState(false);
  const [guest, setGuest] = useState<DraftGuest>({ name: "", email: "", phone: "" });
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [lookupVersion, setLookupVersion] = useState(0);
  const [checkIn, setCheckIn] = useState(walkIn ? hotelToday : "");
  const [checkOut, setCheckOut] = useState(walkIn ? nextDay(hotelToday) : "");
  const [calendarToday, setCalendarToday] = useState(hotelToday);
  const [party, setParty] = useState(1);
  const [quoted, setQuoted] = useState<Quote | null>(null);
  const [quoteVersion, setQuoteVersion] = useState(0);
  const [room, setRoom] = useState("");
  // Several rooms are priced room by room, so the quote covers any room and the party is spread over them.
  const [several, setSeveral] = useState(false);
  const [stayEmail, setStayEmail] = useState("");
  const [stayPhone, setStayPhone] = useState("");
  // Keep drafts across Back/Edit. Only the shared field's validated, canonical
  // value is included in the request, never partial text or a guessed prefix.
  const [phoneDraft, setPhoneDraft] = useState<MobileNumberDraft>();
  const [stayDraft, setStayDraft] = useState<MobileNumberDraft>();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [arrival, setArrival] = useState("");
  const [notes, setNotes] = useState("");
  const [issue, setError] = useState<BookingIssue>("");
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const submitting = useRef(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const stepRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const search = query.trim();
  const results = lookup?.query === search ? lookup : null;
  const guestName = selectedGuest?.name ?? guest.name.trim();
  const needsEmail = Boolean(selectedGuest && !email.safeParse(selectedGuest.email?.trim()).success);
  const guestEmail = selectedGuest ? needsEmail ? stayEmail.trim() : selectedGuest.email!.trim() : guest.email.trim();
  const needsPhone = Boolean(selectedGuest && !normalizePhone(selectedGuest.phone ?? ""));
  const guestPhone = selectedGuest ? selectedGuest.phone || "" : guest.phone;
  const phoneLabel = needsPhone ? "Phone for this stay" : "Phone";
  const validIn = isCalendarDate(checkIn) && checkIn >= calendarToday;
  const nights = validIn && isCalendarDate(checkOut) ? (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000 : 0;
  const dateValid = nights > 0 && nights <= 365;
  const quotedParty = several ? 1 : party;
  const partyValid = Number.isInteger(party) && party >= 1 && party <= 20;
  const stayKey = dateValid && partyValid ? [checkIn, checkOut, quotedParty].join(":") : "";
  const quoteKey = stayKey ? `${stayKey}:${quoteVersion}` : "";
  const currentQuote = quoted?.key === quoteKey ? quoted : null;
  const error = bookingMessage(issue, stayKey, currentQuote);
  const group = useSeveralDeskRooms(currentQuote?.rooms ?? [], party, () => setError(""));
  const planned = several ? group.rooms : plannedRooms(currentQuote?.rooms ?? [], [{ typeId: room, guests: party }]);
  const severalIssue = several && step > 0 && currentQuote && !currentQuote.error ? group.problem : null;
  const total = sumPesos(planned.map(item => item.type.subtotal));
  const stayBlock = planned.find(item => item.type.stayBlock)?.type.stayBlock;
  const stayLabel = dateValid ? stayDates.formatRange(Date.parse(checkIn), Date.parse(checkOut)) : "";
  const locked = saving || uncertain;
  const choosing = !selectedGuest && !newGuest;
  const partyIssue = !partyValid ? "Enter 1 to 20 guests." : "";
  const dateIssue = checkIn && !validIn ? "Choose today or a later check-in date."
    : checkOut && checkIn && nights <= 0 ? "Checkout must be after check-in."
    : nights > 365 ? "Choose a stay of up to 365 nights." : "";

  useEffect(() => {
    const controller = new AbortController();
    async function loadHotelDate() {
      const response = await fetchPublic("/api/front-desk/availability?calendar=1", { signal: controller.signal });
      const body = await readResponse(response);
      const date: unknown = body.data?.hotelToday;
      if (controller.signal.aborted || !response.ok || typeof date !== "string" || !isCalendarDate(date)) return;
      // A late calendar response must not change the payload while resolving a booking.
      if (submitting.current || attempt.current) return;
      setCalendarToday(date);
      if (walkIn && date !== hotelToday) {
        setRoom("");
        setCheckIn(date);
        setCheckOut(current => current === nextDay(hotelToday) || current <= date ? nextDay(date) : current);
      }
    }
    void loadHotelDate().catch(() => { /* The server rechecks dates when quoting and booking. */ });
    return () => controller.abort();
  }, [hotelToday, walkIn]);

  useEffect(() => {
    if (selectedGuest || newGuest || search.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetchPublic("/api/front-desk/guests?query=" + encodeURIComponent(search), { signal: controller.signal, cache: "no-store" });
        const body = await readResponse(response);
        if (controller.signal.aborted) return;
        setLookup({ query: search, guests: body.data ?? [], error: response.ok ? undefined : body.error });
      } catch {
        if (!controller.signal.aborted) setLookup({ query: search, guests: [], error: "Guest search is unavailable. Try again." });
      }
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [lookupVersion, newGuest, search, selectedGuest]);

  useEffect(() => {
    if (step !== 1 || !quoteKey) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ checkIn, checkOut, guests: String(quotedParty) });
        const response = await fetchPublic("/api/front-desk/availability?" + params, { signal: controller.signal, cache: "no-store" });
        const body = await readResponse(response);
        if (controller.signal.aborted) return;
        const available = (body.data ?? []) as AvailableRoomType[];
        if (!response.ok || !Array.isArray(available) || available.some(type => !Number.isFinite(type.subtotal) || type.subtotal < 0)) {
          setQuoted({ key: quoteKey, rooms: [], error: userMessage(body.error, "Availability could not be checked. Try again.") });
          return;
        }
        setQuoted({ key: quoteKey, rooms: available.filter(type => type.availableUnits > 0) });
      } catch {
        if (!controller.signal.aborted) setQuoted({ key: quoteKey, rooms: [], error: "Availability could not be checked. Try again." });
      }
    }, 240);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [checkIn, checkOut, quotedParty, quoteKey, step]);

  function moveTo(next: number, focusRoom = false) {
    setError("");
    setStep(next);
    window.requestAnimationFrame(() => {
      const form = stepRef.current?.closest("form");
      if (form) form.scrollTop = 0;
      const chosen = focusRoom && form?.querySelector<HTMLInputElement>('input[type="radio"]:checked');
      if (chosen) chosen.focus();
      else stepRef.current?.focus({ preventScroll: true });
    });
  }

  function showError(message: BookingIssue) {
    setError(message);
    window.requestAnimationFrame(() => errorRef.current?.focus());
  }

  function changeCheckIn(value: string) {
    setCheckIn(value);
    setRoom("");
    if (isCalendarDate(value) && (!checkOut || checkOut <= value)) setCheckOut(nextDay(value));
  }

  function toggleSeveral() {
    const size = several ? party : Math.max(2, party);
    setParty(size);
    group.place(several ? [] : planned.map(item => item.type), size);
    setRoom("");
    setSeveral(!several);
  }

  function complete(row: Record<string, unknown>) {
    if (typeof row.reservation_id !== "string" || typeof row.confirmation_number !== "string") return false;
    onCreated({ id: row.reservation_id, confirmation_number: row.confirmation_number, guest_name: typeof row.guest_name === "string" ? row.guest_name : guestName, total: Number(row.total), source, rooms: planned.length });
    return true;
  }

  async function submit() {
    if (!planned.length || submitting.current) return;
    const [first] = planned;
    const endpoint = planned.length > 1 ? "/api/front-desk/booking-groups" : "/api/front-desk/reservations";
    const payload = {
      guestId: selectedGuest?.id, guestName: selectedGuest ? "" : guestName.trim(), email: selectedGuest && !needsEmail ? "" : guestEmail.trim(), phone: selectedGuest ? "" : guestPhone.trim(),
      stayPhone: stayPhone.trim() || undefined, expectedArrival: arrival || undefined, specialRequests: notes.trim() || undefined,
      ...(planned.length > 1 ? { rooms: planned.map(({ type, guests }) => ({ roomType: type.name, guests, quotedTotal: type.subtotal })) }
        : { roomType: first.type.name, quotedTotal: first.type.subtotal, guests: first.guests }),
      checkIn, checkOut, source,
    };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
    const idempotencyKey = attempt.current.key;
    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      if (uncertain) {
        const lookup = await fetchPublic(endpoint + "?requestId=" + encodeURIComponent(idempotencyKey), { cache: "no-store" });
        const found = await readResponse(lookup);
        if (!lookup.ok) {
          showError(userMessage(found.error, "We couldn't check the earlier booking. Try checking again."));
          return;
        }
        if (found.data && complete(found.data)) return;
        if (found.data === null) {
          setUncertain(false);
          showError("No saved booking was found. Review the stay before trying again.");
        } else showError("The previous request could not be verified. Check the status again.");
        return;
      }
      const response = await fetchPublic(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, idempotencyKey }),
      });
      const body = await readResponse(response);
      if (response.ok && body.data && complete(body.data)) return;
      if (response.ok || body.outcome === "unknown" || response.status >= 500) {
        setUncertain(true);
        showError("The booking may have been saved. Check this request before continuing.");
        return;
      }
      setUncertain(false);
      if (body.code === "ROOM_TYPE_UNAVAILABLE" || body.code === "BOOKING_QUOTE_CHANGED") {
        setRoom("");
        setQuoteVersion(value => value + 1);
        moveTo(1);
        if (body.code === "BOOKING_QUOTE_CHANGED" && planned.length === 1) {
          showError({ stayKey, roomId: first.type.id, oldTotal: first.type.subtotal });
          return;
        }
      }
      if (body.code === "GUEST_PROFILE_CHANGED" || body.code === "GUEST_SELECTION_REQUIRED") {
        clearProfile();
        setNewGuest(false);
        setLookup(null);
        setQuery(guestEmail || guestName);
        moveTo(0);
      }
      showError(userMessage(body.error, "The booking could not be saved. Review the details and try again."));
    } catch {
      setUncertain(true);
      showError("The booking may have been saved. Check this request before continuing.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function clearProfile() {
    setSelectedGuest(null);
    setStayEmail("");
    setStayPhone("");
    setStayDraft(undefined);
    setQuery("");
    setError("");
  }

  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (step === 2) {
      if (planned.length) void submit();
      else moveTo(1);
      return;
    }
    if (step === 0 && choosing) {
      showError("Select a saved profile or enter a new guest.");
      return;
    }
    const form = event.currentTarget;
    if (!form.checkValidity()) {
      const first = form.querySelector<HTMLInputElement>("input:invalid");
      if (first?.closest("details")) setOptionsOpen(true);
      window.requestAnimationFrame(() => first?.focus());
      return;
    }
    const values = new FormData(form);
    if (step === 0) {
      if (newGuest) setGuest({ ...guest, phone: String(values.get("phone") ?? "") });
      if (needsPhone) setStayPhone(String(values.get("stayPhone") ?? ""));
      moveTo(1);
    } else {
      if (!planned.length) return showError("Choose an available room type.");
      if (severalIssue) return showError(`${severalIssue}.`);
      if (!needsPhone) setStayPhone(String(values.get("stayPhone") ?? ""));
      moveTo(2);
    }
  }

  const action = saving ? (uncertain ? "Checking status…" : "Creating reservation…")
    : uncertain ? "Check booking status" : step === 0 ? "Continue"
    : step === 1 ? "Review reservation" : !planned.length ? "Review stay" : planned.length > 1 ? `Create ${planned.length} reservations` : walkIn ? "Create & continue to check-in" : "Create reservation";

  return (
    <DeskSheet busy={locked} onClose={() => { if (!submitting.current) onClose(); }} className={styles.dialog}
      title={walkIn ? "Walk-in reservation" : "New reservation"}
      description={step === 0 ? walkIn ? "Create the stay, then continue to check-in." : "Book a stay at the front desk or by phone."
        : step === 1 ? guestName + " · " + source : "Check the guest, stay and total."}
      initialFocusRef={initialGuest ? stepRef : searchRef}
      footer={<div className={styles.footer}>
        {step === 0 ? <div className={styles.quote}>
          <span>{source}</span><strong>{stayLabel || "Choose dates next"}</strong>
        </div> : <div className={styles.quote} role="status">
          <span>{severalIssue ?? (planned.length > 1 ? `Quoted total, ${roomCount(planned.length)}` : planned.length ? "Quoted total" : stayLabel ? nightCount(nights) : "Stay dates")}</span>
          <strong>{planned.length ? formatPeso(total) : !quoteKey ? "Choose dates and guests" : !currentQuote ? "Checking…" : "Select a room type"}</strong>
        </div>}
        <div className={styles.footerActions}>
          {step > 0 && !uncertain && <button type="button" className={styles.back} onClick={() => moveTo(step - 1)} disabled={saving}>Back</button>}
          <button type="submit" form={formId} className="btn desk-primary" disabled={saving || (step === 1 && (!planned.length || Boolean(severalIssue)))}>{action}</button>
        </div>
      </div>}>
      <ol className={styles.steps} aria-label="Booking progress">
        {steps.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined}>
          {index < step ? <button type="button" aria-label={`Return to ${label.toLowerCase()}`} disabled={locked} onClick={() => moveTo(index)}>
            <span><Check size={14} aria-hidden="true" /></span>{label}</button> : <><span>{index + 1}</span>{label}</>}
        </li>)}
      </ol>
      <form id={formId} className={styles.form} onSubmit={advance} noValidate>
        <h3 tabIndex={-1} ref={stepRef}>{step === 0 ? "Who is staying?" : step === 1 ? several ? "Choose the stay and rooms" : "Choose the stay and room type" : "Review this reservation"}</h3>
        {error && <p className={styles.error} ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
        {step === 0 && (choosing ? <>
          <label className={styles.field}>Find an existing guest
            <span className={styles.search}><Search size={17} aria-hidden="true" />
              <input ref={searchRef} type="search" maxLength={120} value={query} onChange={event => { setQuery(event.target.value); setError(""); }}
                placeholder="Name, email or phone" autoComplete="off" />
            </span>
          </label>
          <div className={styles.lookup}>
            {search.length < 2 ? <p>Enter at least two characters to find a saved profile.</p>
              : !results ? <p role="status">Searching guest profiles…</p>
              : results.error ? <div role="alert">{results.error} <button type="button" className={styles.link} onClick={() => { setLookup(null); setLookupVersion(value => value + 1); }}>Retry search</button></div>
              : !results.guests.length ? <p role="status">No matching profiles. Try another name or enter a new guest.</p>
              : <ul className={styles.matches} aria-label="Matching guest profiles">{results.guests.map(profile => <li key={profile.id}>
                <button type="button" onClick={() => { setSelectedGuest(profile); setError(""); window.requestAnimationFrame(() => stepRef.current?.focus()); }}>
                  <GuestIdentity name={profile.name} contact={[profile.email, profile.phone].filter(Boolean).join(" · ") || profile.id}>
                    <span className={styles.select}>Select</span>
                  </GuestIdentity>
                </button></li>)}</ul>}
          </div>
          <button type="button" aria-label="Enter a new guest" className={styles.newGuest} onClick={() => {
            setNewGuest(true); setError("");
            window.requestAnimationFrame(() => stepRef.current?.closest("form")?.querySelector("input")?.focus());
          }}>
            <span className={styles.initials}><UserPlus size={19} aria-hidden="true" /></span>
            <span className={styles.details}><strong>Enter a new guest</strong><small>Add a name and contact details for a first stay.</small></span>
          </button>
        </> : <>
          {selectedGuest && <div className={styles.profile}>
            <GuestIdentity name={selectedGuest.name} contact={[selectedGuest.email, selectedGuest.phone].filter(Boolean).join(" · ") || "No contact details on file"}>
              <button type="button" className={styles.link} onClick={() => { clearProfile(); window.requestAnimationFrame(() => searchRef.current?.focus()); }}>Change guest</button>
            </GuestIdentity>
          </div>}
          {(newGuest || needsPhone || needsEmail) && <div className={styles.fields}>
            {newGuest && <ContactInput name="guestName" label="Guest full name" value={guest.name} issue={guestName.length < 2 ? "Enter the guest’s full name." : ""}
              onChange={name => setGuest({ ...guest, name })} />}
            {(newGuest || needsEmail) && <ContactInput name="email" email label={newGuest ? "Email" : "Email for this stay"}
              value={newGuest ? guest.email : stayEmail} issue={email.safeParse(guestEmail).success ? "" : "Enter a valid email address."}
              onChange={value => newGuest ? setGuest({ ...guest, email: value }) : setStayEmail(value)} />}
            {(newGuest || needsPhone) && <MobileNumberField className={styles.phone} autoComplete="off" label={phoneLabel}
              name={needsPhone ? "stayPhone" : "phone"} draft={needsPhone ? stayDraft : phoneDraft} onDraftChange={needsPhone ? setStayDraft : setPhoneDraft} />}
          </div>}
          {newGuest && <button type="button" className={styles.link} onClick={() => {
            setNewGuest(false); setError(""); setStayDraft(undefined); setStayPhone("");
            window.requestAnimationFrame(() => searchRef.current?.focus());
          }}>Find a saved guest</button>}
        </>)}
        {step === 1 && <>
          <div className={styles.dates}>
            <label className={styles.field}>Check-in<input type="date" required min={calendarToday} readOnly={walkIn}
              aria-invalid={!!checkIn && !validIn || undefined} aria-describedby={dateIssue ? "stay-issue" : undefined} value={checkIn} onChange={event => changeCheckIn(event.target.value)} /></label>
            <label className={styles.field}>Checkout<input type="date" required min={validIn ? nextDay(checkIn) : nextDay(calendarToday)}
              aria-invalid={!!checkOut && !!dateIssue || undefined} aria-describedby={dateIssue ? "stay-issue" : undefined} value={checkOut} onChange={event => { setCheckOut(event.target.value); setRoom(""); }} /></label>
            <PartySize value={party} invalid={!partyValid} onChange={count => { setParty(count); setRoom(""); if (several) group.resize(count); }} />
            {!walkIn && <label className={styles.field}>Booking source<select value={source} onChange={event => setSource(event.target.value === "Phone" ? "Phone" : "Front Desk")}>
              <option value="Front Desk">Front Desk</option><option value="Phone">Phone</option></select></label>}
          </div>
          {dateIssue && <p id="stay-issue" className={styles.error} role="alert">{dateIssue}</p>}
          {partyIssue && <p id="party-issue" className={styles.error} role="alert">{partyIssue}</p>}
          <div className={styles.inventory}>
            <button type="button" className={styles.link} onClick={toggleSeveral}>{several ? "Book one room" : "Book several rooms together"}</button>
            {!quoteKey ? !dateIssue && !partyIssue && <p className={styles.empty}><CalendarDays size={20} />Choose stay dates to see available room types.</p>
              : !currentQuote ? <div className={styles.checking} role="status">Checking availability…</div>
              : currentQuote.error ? <div role="alert">{currentQuote.error} <button type="button" className={styles.link} onClick={() => setQuoteVersion(value => value + 1)}>Retry availability</button></div>
              : !currentQuote.rooms.length ? <p role="status">No room types are available for this stay. Try different dates or a smaller party.</p>
              : several ? <SeveralRooms group={group} />
              : <RoomChoices rooms={currentQuote.rooms} value={room} onSelect={id => { setRoom(id); setError(""); }} />}
          </div>
          <details className={styles.options} open={optionsOpen} onToggle={event => setOptionsOpen(event.currentTarget.open)}>
            <summary>Arrival and contact details <span>{notes || arrival || (!needsPhone && stayDraft?.text) ? "Added" : "Optional"}</span></summary>
            <div className={styles.fields}>
              {!walkIn && <label className={styles.field}>Expected arrival<input type="time" value={arrival} onChange={event => setArrival(event.target.value)} /></label>}
              {!needsPhone && <MobileNumberField label="Phone for this stay" name="stayPhone" required={false} autoComplete="off"
                className={styles.phone} draft={stayDraft} onDraftChange={setStayDraft} />}
              <label className={styles.field}>Special requests<textarea rows={2} maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
            </div>
          </details>
        </>}
        {step > 0 && stayBlock && <p className={styles.ruleNote} role="status"><strong>This stay is outside a stay rule.</strong> {stayBlockMessage(stayBlock)} Guests can&apos;t book it online, but you can still continue.</p>}
        {step === 2 && !planned.length && <p role="alert">The hotel date changed. Review the stay and choose a room type again.</p>}
        {step === 2 && planned.length > 0 && <BookingReview guest={guestName} contact={[guestEmail, stayPhone || guestPhone].filter(Boolean).join(" · ")}
          dates={stayLabel} source={source} rooms={planned} arrival={arrival} notes={notes} edit={locked ? undefined : moveTo} />}
        {uncertain && !saving && <button type="button" className={styles.link} onClick={onReviewBookings ?? onClose}>{onReviewBookings ? "Review bookings" : "Close booking form"}</button>}
      </form>
    </DeskSheet>
  );
}
