"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, CalendarCheck2, CalendarDays, ChevronRight, Layers, Search, UserPlus } from "lucide-react";
import { z } from "zod";
import { Modal } from "@/components/ui/Modal";
import { MobileNumberField, type MobileNumberDraft } from "@/components/ui/mobile-number-field";
import { BookingReview, ContactInput, GuestIdentity, PartySize, RoomChoices, SeveralRooms } from "./staff-booking-parts";
import { plannedRooms, useSeveralDeskRooms } from "./use-several-desk-rooms";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { createStaffBooking, findStaffBooking } from "@/lib/staff-booking-client";
import { BOOKING_QUOTE_CHANGED_MESSAGE } from "@/lib/error-messages";
import { formatPeso } from "@/lib/format";
import { guestCount, nightCount, roomCount, sumPesos } from "@/lib/group-booking";
import { isCalendarDate, normalizePhone } from "@/lib/input-validation";
import type { AvailableRoomType } from "@/lib/booking";
import { stayBlockMessage } from "@/lib/stay-rules";
import styles from "./staff-booking-dialog.module.css";

export type BookingSource = "Walk-In" | "Front Desk" | "Phone";
export type BookingGuest = { id: string; name: string; email: string | null; phone: string | null };
export type CreatedBooking = { id: string; guest_name: string; total: number; confirmation_number: string; source: BookingSource; rooms: number };

const sources: BookingSource[] = ["Front Desk", "Phone", "Walk-In"];
const formId = "front-desk-booking-form";
const afterDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
const nextDay = (date: string) => afterDays(date, 1);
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
  const [source, setSource] = useState(initialSource);
  const walkIn = source === "Walk-In";
  const [reviewing, setReviewing] = useState(false);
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
  const [optionsOpen, setOptionsOpen] = useState(Boolean(initialGuest));
  const [arrival, setArrival] = useState("");
  const [notes, setNotes] = useState("");
  const [issue, setError] = useState<BookingIssue>("");
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const submitting = useRef(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const guestRef = useRef<HTMLHeadingElement>(null);
  const stayRef = useRef<HTMLHeadingElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const search = query.trim();
  const results = lookup?.query === search ? lookup : null;
  const guestName = selectedGuest?.name ?? guest.name.trim();
  const needsEmail = Boolean(selectedGuest && !email.safeParse(selectedGuest.email?.trim()).success);
  const guestEmail = selectedGuest ? needsEmail ? stayEmail.trim() : selectedGuest.email!.trim() : guest.email.trim();
  const needsPhone = Boolean(selectedGuest && !normalizePhone(selectedGuest.phone ?? ""));
  const guestPhone = selectedGuest ? selectedGuest.phone || "" : guest.phone;
  const phoneLabel = needsPhone ? "Phone for this stay" : "Phone";
  const latestCheckIn = afterDays(calendarToday, 730);
  const validIn = isCalendarDate(checkIn) && checkIn >= calendarToday && checkIn <= latestCheckIn;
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
  const severalIssue = several && currentQuote && !currentQuote.error ? group.problem : null;
  const total = sumPesos(planned.map(item => item.type.subtotal));
  const stayBlock = planned.find(item => item.type.stayBlock)?.type.stayBlock;
  const stayLabel = dateValid ? stayDates.formatRange(Date.parse(checkIn), Date.parse(checkOut)) : "";
  const locked = saving || uncertain;
  const choosing = !selectedGuest && !newGuest;
  const partyIssue = !partyValid ? "Enter 1 to 20 guests." : "";
  const dateIssue = checkIn > latestCheckIn ? "Choose a check-in within the next 730 days."
    : checkIn && !validIn ? "Choose today or a later check-in date."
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
    // Editing guest details must not silently reprice a previously selected room.
    // Stay changes and a server conflict each get a new quote key.
    if (reviewing || !quoteKey || currentQuote) return;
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
  }, [checkIn, checkOut, quotedParty, quoteKey, reviewing, currentQuote]);

  function edit(section: "guest" | "stay" | "room") {
    setError("");
    setReviewing(false);
    window.requestAnimationFrame(() => {
      const roomInput = section === "room" && formRef.current?.querySelector<HTMLElement>('input[type="radio"]:checked, [data-selected="true"] button[aria-pressed="true"][data-room-count]');
      const target = roomInput || (section === "guest" ? guestRef.current : stayRef.current);
      target?.focus();
      target?.scrollIntoView?.({ block: "nearest" });
    });
  }

  function changeSource(next: BookingSource) {
    if (walkIn !== (next === "Walk-In")) {
      if (next === "Walk-In") {
        setCheckIn(calendarToday);
        if (checkOut <= calendarToday) setCheckOut(nextDay(calendarToday));
        setArrival("");
      }
      setRoom("");
      group.place([]);
      setError("");
    }
    setSource(next);
  }

  function showError(message: BookingIssue) {
    setError(message);
    window.requestAnimationFrame(() => errorRef.current?.focus());
  }

  function changeCheckIn(value: string) {
    setCheckIn(value);
    setRoom("");
    if (several) group.place([]);
    if (isCalendarDate(value) && (!checkOut || checkOut <= value)) setCheckOut(nextDay(value));
  }

  function toggleSeveral() {
    const size = several ? party : Math.max(2, party);
    setParty(size);
    group.place(several ? [] : planned.map(item => item.type), size);
    setRoom("");
    setSeveral(!several);
    setError("");
  }

  function complete(row: Record<string, unknown>) {
    onCreated({ id: String(row.reservation_id), confirmation_number: String(row.confirmation_number), guest_name: typeof row.guest_name === "string" ? row.guest_name : guestName, total: Number(row.total), source, rooms: planned.length });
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
        const found = await findStaffBooking(endpoint, idempotencyKey);
        if (found.state === "saved") return complete(found.row);
        if (found.state === "none") setUncertain(false);
        return showError(found.problem);
      }
      const result = await createStaffBooking(endpoint, payload, idempotencyKey);
      if (result.state === "saved") return complete(result.row);
      setUncertain(result.state === "unknown");
      if (result.state === "unknown") return showError(result.problem);
      const { code } = result;
      if (code === "ROOM_TYPE_UNAVAILABLE" || code === "BOOKING_QUOTE_CHANGED") {
        setRoom("");
        setQuoteVersion(value => value + 1);
        group.place([]);
        edit("stay");
        if (code === "BOOKING_QUOTE_CHANGED" && planned.length === 1) {
          showError({ stayKey, roomId: first.type.id, oldTotal: first.type.subtotal });
          return;
        }
      }
      if (code === "GUEST_PROFILE_CHANGED" || code === "GUEST_SELECTION_REQUIRED") {
        clearProfile();
        setNewGuest(false);
        setLookup(null);
        setQuery(guestEmail || guestName);
        edit("guest");
      }
      showError(result.problem);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function clearProfile() {
    setSelectedGuest(null);
    setOptionsOpen(false);
    setStayEmail("");
    setStayPhone("");
    setStayDraft(undefined);
    setQuery("");
    setError("");
  }

  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (reviewing) {
      if (planned.length) void submit();
      else edit("stay");
      return;
    }
    if (choosing) {
      showError("Select a saved profile or enter a new guest.");
      return;
    }
    const form = event.currentTarget;
    if (!form.checkValidity()) {
      const first = form.querySelector<HTMLInputElement>("input:invalid");
      if (first?.closest("details")) setOptionsOpen(true);
      if (first?.type === "date" && !first.value) showError("Choose your check-in and checkout dates.");
      window.requestAnimationFrame(() => first?.focus());
      return;
    }
    if (!planned.length) return showError("Choose an available room type.");
    if (severalIssue) return showError(`${severalIssue}.`);
    const values = new FormData(form);
    if (newGuest) setGuest({ ...guest, phone: String(values.get("phone") ?? "") });
    setStayPhone(String(values.get("stayPhone") ?? ""));
    setError("");
    setReviewing(true);
    window.requestAnimationFrame(() => {
      if (formRef.current) formRef.current.scrollTop = 0;
      reviewRef.current?.focus({ preventScroll: true });
    });
  }

  const action = saving ? (uncertain ? "Checking status…" : "Creating reservation…")
    : uncertain ? "Check booking status" : !reviewing ? "Review reservation"
    : !planned.length ? "Review stay" : planned.length > 1 ? `Create ${planned.length} reservations` : walkIn ? "Create & continue to check-in" : "Create reservation";
  const dirty = reviewing || Boolean(guest.name || guest.email || phoneDraft?.text || stayDraft?.text || stayEmail ||
    arrival || notes || room || group.rooms.length || selectedGuest !== (initialGuest ?? null) ||
    source !== initialSource || party !== 1 || (walkIn ? checkOut !== nextDay(calendarToday) : checkIn || checkOut));

  return (
    <Modal isOpen closeOnOverlayClick={false} showCloseButton={!locked} closeOnEscape={!locked} unsaved={dirty}
      onClose={() => { if (!locked && !submitting.current) onClose(); }}
      className={`desk-sheet ${styles.dialog} ${reviewing ? styles.summary : styles.compare}`}
      headerBrand={<span className={styles.brand}><CalendarCheck2 size={22} aria-hidden="true" /></span>}
      title={reviewing ? "Review reservation" : walkIn ? "Walk-in reservation" : "New booking"}
      initialFocusRef={initialGuest ? stayRef : searchRef}
      footer={<div className={styles.footer}>
        <div className={styles.quote} role="status">
          <span>{severalIssue ?? (planned.length > 1 ? `Quoted total, ${roomCount(planned.length)}` : planned.length ? "Quoted total" : stayLabel && partyValid ? `${nightCount(nights)} · ${guestCount(party)}` : "Stay dates")}</span>
          <strong>{planned.length ? formatPeso(total) : !quoteKey ? "Choose dates and guests" : !currentQuote ? "Checking…" : currentQuote.error ? "Quote unavailable" : !currentQuote.rooms.length ? "No rooms available" : "Select a room type"}</strong>
        </div>
        <div className={styles.footerActions}>
          {reviewing && !uncertain && <button type="button" className={styles.back} onClick={() => edit("stay")} disabled={saving}>Back</button>}
          <button type="submit" form={formId} className="btn desk-primary" disabled={saving || (!reviewing && (!planned.length || Boolean(severalIssue) || choosing))}>
            {action}{!reviewing && <ArrowRight size={17} aria-hidden="true" />}
          </button>
        </div>
      </div>}>
      <form ref={formRef} id={formId} className={styles.form} onSubmit={advance} noValidate>
        {error && <p className={styles.error} ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
        {!reviewing ? <div className={styles.workspace}>
          <section className={styles.panel} aria-labelledby="booking-guest-label">
            <div className={styles.panelHeader}>
              <h3 id="booking-guest-label" tabIndex={-1} ref={guestRef}>Guest</h3>
              <div className={styles.sources} role="group" aria-label="Booking source">
                {sources.map(item => <button key={item} type="button" aria-pressed={source === item}
                  onClick={() => changeSource(item)}>{item === "Walk-In" ? "Walk-in" : item}</button>)}
              </div>
            </div>
            {choosing ? <>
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
                    <button type="button" onClick={() => { setSelectedGuest(profile); setOptionsOpen(true); setError(""); window.requestAnimationFrame(() => guestRef.current?.focus()); }}>
                      <GuestIdentity name={profile.name} contact={[profile.email, profile.phone].filter(Boolean).join(" · ") || "No contact details on file"}>
                        <ChevronRight size={18} aria-hidden="true" />
                      </GuestIdentity>
                    </button></li>)}</ul>}
              </div>
              <button type="button" aria-label="Enter a new guest" className={styles.newGuest} onClick={() => {
                setNewGuest(true); setError("");
                window.requestAnimationFrame(() => formRef.current?.querySelector("input")?.focus());
              }}>
                <span className={styles.initials}><UserPlus size={19} aria-hidden="true" /></span>
                <span className={styles.details}><strong>Enter a new guest</strong><small>First stay at Haven</small></span>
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
            </>}
              <details className={styles.options} open={optionsOpen} onToggle={event => setOptionsOpen(event.currentTarget.open)}>
                <summary>{[!walkIn && "Arrival", !choosing && !needsPhone && "Phone", "Requests"].filter(Boolean).join(" · ")} <span>{notes || arrival || (!needsPhone && stayDraft?.text) ? "Added" : "Optional"}</span></summary>
                <div className={styles.fields}>
                  {!walkIn && <label className={styles.field}>Expected arrival<input type="time" value={arrival} onChange={event => setArrival(event.target.value)} /></label>}
                  {!choosing && !needsPhone && <MobileNumberField label="Phone for this stay" name="stayPhone" required={false} autoComplete="off"
                    className={styles.phone} draft={stayDraft} onDraftChange={setStayDraft} />}
                  <label className={styles.field}>Special requests<textarea rows={2} maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
                </div>
              </details>
          </section>
          <section className={styles.panel} aria-labelledby="booking-stay-label">
            <div className={styles.panelHeader}>
              <h3 id="booking-stay-label" tabIndex={-1} ref={stayRef}>Stay &amp; room</h3>
              <button type="button" className={styles.link} onClick={toggleSeveral}><Layers size={16} aria-hidden="true" />{several ? "Book one room" : "Book several rooms together"}</button>
            </div>
            <div className={styles.dates}>
              <label className={styles.field}>Check-in<input type="date" required data-today={calendarToday} min={calendarToday} max={latestCheckIn} readOnly={walkIn}
                aria-invalid={!!checkIn && !validIn || undefined} aria-describedby={dateIssue ? "stay-issue" : undefined} value={checkIn} onChange={event => changeCheckIn(event.target.value)} /></label>
              <label className={styles.field}>Checkout<input type="date" required data-today={calendarToday} min={validIn ? nextDay(checkIn) : nextDay(calendarToday)} max={afterDays(validIn ? checkIn : latestCheckIn, 365)}
                aria-invalid={!!checkOut && !!dateIssue || undefined} aria-describedby={dateIssue ? "stay-issue" : undefined} value={checkOut} onChange={event => { setCheckOut(event.target.value); setRoom(""); if (several) group.place([]); }} /></label>
              <PartySize value={party} invalid={!partyValid} onChange={count => { setParty(count); setRoom(""); if (several) group.resize(count); }} />
            </div>
            {dateIssue && <p id="stay-issue" className={styles.error} role="alert">{dateIssue}</p>}
            {partyIssue && <p id="party-issue" className={styles.error} role="alert">{partyIssue}</p>}
            <div className={styles.inventory}>
              {!quoteKey ? !dateIssue && !partyIssue && <p className={styles.empty}><CalendarDays size={20} />Choose stay dates to see available room types.</p>
                : !currentQuote ? <div className={styles.checking} role="status">Checking availability…</div>
                : currentQuote.error ? <div role="alert">{currentQuote.error} <button type="button" className={styles.link} onClick={() => setQuoteVersion(value => value + 1)}>Retry availability</button></div>
                : !currentQuote.rooms.length ? <p role="status">No room types are available for this stay. Try different dates or a smaller party.</p>
                : several ? <SeveralRooms group={group} />
                : <RoomChoices rooms={currentQuote.rooms} value={room} onSelect={id => { setRoom(id); setError(""); }} />}
            </div>
            {stayBlock && <p className={styles.ruleNote} role="status"><strong>This stay is outside a stay rule.</strong> {stayBlockMessage(stayBlock)} Guests can&apos;t book it online, but you can still continue.</p>}
          </section>
        </div> : <div ref={reviewRef} className={styles.reviewBody} tabIndex={-1}>
          {stayBlock && <p className={styles.ruleNote}><strong>Stay rule exception.</strong> {stayBlockMessage(stayBlock)}</p>}
          {!planned.length ? <p role="alert">The hotel date changed. Review the stay and choose a room type again.</p>
            : <BookingReview guest={guestName} contact={[guestEmail, stayPhone || guestPhone].filter(Boolean).join(" · ")}
              dates={stayLabel} source={source} rooms={planned} arrival={arrival} notes={notes} edit={locked ? undefined : edit} />}
          {uncertain && !saving && <button type="button" className={styles.link} onClick={onReviewBookings ?? onClose}>{onReviewBookings ? "Review bookings" : "Close booking form"}</button>}
        </div>}
      </form>
    </Modal>
  );
}
