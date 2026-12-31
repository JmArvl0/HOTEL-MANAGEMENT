"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useEffect, useRef, useState } from "react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, CalendarClock, CheckCircle2, Clock3, MessageSquareText } from "lucide-react";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ModalTiles } from "@/components/ui/modal-parts";
import { ChangePrice, StayComparison } from "@/components/shared/stay-change";
import { calculateNights } from "@/lib/room-nights";
import { CancelReservation, type CancelGroup } from "@/components/customer/cancel-reservation";
import { formatPeso, formatStayDate } from "@/lib/format";
import { useCustomerToast } from "@/components/customer/customer-toast";

export interface OpenChangeRequest {
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  requestedRoomType: string | null;
  reason: string;
}

const noPrice = "We couldn't work out the new price. Please try again.";
const noAvailability = "We couldn't check other rooms. Your current room type is selected.";
const unconfirmed = "We couldn't confirm your change. Check your reservation before trying again.";

/** What the hotel worked out for the chosen dates and room type. Nothing has changed yet. */
interface ChangeQuote { currentTotal: number; total: number; difference: number; requiresReview: boolean }

function validQuote(value: ChangeQuote | undefined): value is ChangeQuote {
  return !!value && Number.isFinite(value.currentTotal) && Number.isFinite(value.total) && value.total >= 0
    && Number.isFinite(value.difference) && typeof value.requiresReview === "boolean";
}

export function ReservationActions({
  id,
  status,
  checkIn,
  checkOut,
  roomType,
  photo,
  illustrativePhoto,
  openRequest,
  breakfastIncluded = false,
  group = null,
}: {
  id: string;
  status: string;
  checkIn: string;
  checkOut: string;
  roomType: string;
  photo?: string;
  illustrativePhoto?: boolean;
  openRequest: OpenChangeRequest | null;
  breakfastIncluded?: boolean;
  group?: CancelGroup | null;
}) {
  const router = useRouter();
  const notify = useCustomerToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Change modal — one complete form: dates, room type, required reason.
  const [changeOpen, setChangeOpen] = useState(false);
  const [newCheckIn, setNewCheckIn] = useState(checkIn);
  const [newCheckOut, setNewCheckOut] = useState(checkOut);
  const [newRoomType, setNewRoomType] = useState(roomType);
  const [reason, setReason] = useState("");
  const [roomOptions, setRoomOptions] = useState<{ name: string; availableUnits: number }[] | null>(null);
  const [optionsNote, setOptionsNote] = useState("");
  // Why a stay rule refuses the new dates for the current room type.
  const [dateNote, setDateNote] = useState("");
  // Set while the guest checks the new price; null while they choose dates and a room.
  const [quote, setQuote] = useState<ChangeQuote | null>(null);
  // The price beside the form, for the exact choice it was worked out for.
  const [preview, setPreview] = useState<{ for: string; quote?: ChangeQuote; note?: string } | null>(null);
  const quoteHeading = useRef<HTMLDivElement>(null);
  const checkInField = useRef<HTMLInputElement>(null);
  const editingQuote = useRef(false);
  const roomBeforeDateChange = useRef(roomType);
  const submitting = useRef(false);
  const idempotencyKey = useRef("");
  const nights = calculateNights(newCheckIn, newCheckOut);
  const datesFit = nights > 0;

  function openChange() {
    setNewCheckIn(checkIn);
    setNewCheckOut(checkOut);
    setNewRoomType(roomType);
    roomBeforeDateChange.current = roomType;
    setReason("");
    setError("");
    setRoomOptions(null);
    setOptionsNote("");
    setDateNote("");
    setQuote(null);
    setPreview(null);
    idempotencyKey.current = crypto.randomUUID();
    setChangeOpen(true);
  }

  function changeDates(start: string, end: string) {
    roomBeforeDateChange.current = newRoomType;
    setNewCheckIn(start);
    setNewCheckOut(end);
    setDateNote("");
    setRoomOptions(null);
    setOptionsNote("");
    setPreview(null);
  }

  // Room-type options come from the authoritative inventory for the chosen
  // dates — never a hardcoded list, never fabricated counts.
  useEffect(() => {
    if (!changeOpen || !datesFit || busy || quote || openRequest) return;
    let current = true;
    const timer = window.setTimeout(() => {
      setOptionsNote("");
      fetchPublic(`/api/account/reservations/${id}/room-options?checkIn=${newCheckIn}&checkOut=${newCheckOut}`, { cache: "no-store" })
        .then((res) => readResponse(res))
        .then((body) => {
          if (!current || submitting.current) return;
          setDateNote(userMessage(body?.notice, ""));
          if (Array.isArray(body?.data)) {
            const options = (body.data as { name: string; availableUnits: number }[]).filter(
              (option) => typeof option?.name === "string" && Number(option?.availableUnits) > 0
            );
            // The current type stays selectable so a date-only change is
            // always possible, even when it has no spare units to advertise.
            if (!options.some((option) => option.name === roomType)) {
              options.unshift({ name: roomType, availableUnits: 0 });
            }
            setRoomOptions(options);
            if (!options.some(option => option.name === roomBeforeDateChange.current)) {
              setOptionsNote(`${roomBeforeDateChange.current} is unavailable for these dates. Your current room type is selected.`);
              roomBeforeDateChange.current = roomType;
            }
            setNewRoomType(selected => options.some(option => option.name === selected) ? selected : roomType);
          } else {
            setOptionsNote(noAvailability);
            setNewRoomType(roomType);
            setRoomOptions([{ name: roomType, availableUnits: 0 }]);
          }
        })
        .catch(() => {
          if (!current || submitting.current) return;
          setOptionsNote(noAvailability);
          setNewRoomType(roomType);
          setRoomOptions([{ name: roomType, availableUnits: 0 }]);
        });
    }, 300);
    return () => { current = false; window.clearTimeout(timer); };
  }, [changeOpen, datesFit, id, newCheckIn, newCheckOut, roomType, busy, quote, openRequest]);

  const changeUrl = `/api/account/reservations/${id}/change-request`;
  const quoteUrl = `${changeUrl}?${new URLSearchParams({ checkIn: newCheckIn, checkOut: newCheckOut, roomType: newRoomType })}`;
  const changed = newCheckIn !== checkIn || newCheckOut !== checkOut || newRoomType !== roomType;
  const checkingRoom = roomOptions === null && newRoomType !== roomType;
  const canPrice = changed && datesFit && !checkingRoom && !(dateNote && newRoomType === roomType);

  // Show the new price while the guest chooses. The review still asks for it again before anything is sent.
  useEffect(() => {
    if (!changeOpen || !canPrice || busy || quote || openRequest) return;
    let active = true;
    const timer = window.setTimeout(() => {
      fetchPublic(quoteUrl, { cache: "no-store" })
        .then(async (response) => {
          const body = await readResponse(response);
          if (!active || submitting.current) return;
          const data = response.ok && validQuote(body?.data) ? body.data : undefined;
          setPreview({ for: quoteUrl, quote: data, note: data ? undefined : userMessage(body?.error, noPrice) });
        })
        .catch(() => { if (active && !submitting.current) setPreview({ for: quoteUrl, note: noPrice }); });
    }, 400);
    return () => { active = false; window.clearTimeout(timer); };
  }, [changeOpen, canPrice, quoteUrl, busy, quote, openRequest]);

  useEffect(() => {
    if (quote) quoteHeading.current?.focus();
    else if (editingQuote.current) {
      editingQuote.current = false;
      checkInField.current?.focus();
    }
  }, [quote]);

  if (!["pending", "confirmed"].includes(status)) return null;

  async function loadQuote() {
    const response = await fetchPublic(quoteUrl, { cache: "no-store" });
    const body = await readResponse(response);
    if (response.ok && validQuote(body?.data)) {
      setQuote(body.data);
      setPreview({ for: quoteUrl, quote: body.data });
    } else {
      setQuote(null);
      setPreview(null);
      setError(userMessage(body?.error, noPrice));
    }
  }

  async function handleReview() {
    // Synchronous ref guard: React state hasn't flushed on a fast
    // double-click, so `busy` alone cannot stop the second request.
    if (submitting.current || checkingRoom) return;
    const trimmedReason = reason.trim();
    if (!datesFit) {
      setError("Check-out must be after check-in.");
      return;
    }
    if (trimmedReason.length < 3) {
      setError("Tell us why you'd like to make this change (at least 3 characters).");
      return;
    }
    if (!changed) {
      setError("Nothing to change yet — adjust the dates or room type first.");
      return;
    }
    if (dateNote && newRoomType === roomType) {
      setError(dateNote);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await loadQuote();
    } catch {
      setError(noPrice);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function handleConfirm() {
    if (submitting.current || !quote) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic(changeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkIn: newCheckIn,
          checkOut: newCheckOut,
          roomType: newRoomType,
          reason: reason.trim(),
          idempotencyKey: idempotencyKey.current,
          expectedTotal: quote.total,
          expectedReview: quote.requiresReview,
        }),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        if (body.code === "CHANGE_PREVIEW_MOVED") {
          setQuote(null);
          setPreview(null);
          try { await loadQuote(); } catch { setError(noPrice); return; }
        }
        setError(userMessage(body.error, "Unable to change the reservation."));
        return;
      }
      if (!["pending", "approved", "executed"].includes(body.data?.status)) {
        setError(unconfirmed);
        return;
      }
      setChangeOpen(false);
      setReason("");
      if (body.data?.status === "executed") {
        notify({
          title: "Reservation updated",
          detail: `Your new total is ${formatPeso(body.data.calculatedTotal ?? quote.total)}.`,
          tone: "success",
        });
      } else {
        notify({
          title: "Change request submitted",
          detail: "Your current booking stays in place until the hotel updates it.",
          tone: "success",
        });
      }
      router.refresh();
    } catch {
      setError(unconfirmed);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const roomTypeOptions = (roomOptions ?? [{ name: newRoomType, availableUnits: 0 }]).map((option) => ({
    value: option.name,
    label: option.name,
    hint: option.name === roomType ? "Your room type now" : checkingRoom ? "Requested room type" : `${option.availableUnits} available`,
  }));
  const live = canPrice && preview?.for === quoteUrl ? preview : null;
  const currentStay = { checkIn, checkOut, roomType, photo, illustrativePhoto };
  const requestedStay = { checkIn: newCheckIn, checkOut: newCheckOut, roomType: newRoomType,
    ...(newRoomType === roomType ? { photo, illustrativePhoto } : {}) };
  const livePrice = <div className="gc-stack">
    {changed && datesFit ? <StayComparison current={currentStay} requested={requestedStay} /> : <div className="gc-current">
      <small>Current stay</small>
      <strong>{roomType}</strong>
      <span>{formatStayDate(checkIn)} – {formatStayDate(checkOut)}</span>
    </div>}
    <div className="gc-stack" role="status" aria-live="polite">
    {live?.quote ? <>
      <ChangePrice {...live.quote} nights={nights} />
      {live.quote.requiresReview && <p className="gc-status"><Clock3 size={16} aria-hidden="true" />Hotel review required</p>}
    </> : <p>{live?.note ?? (!datesFit ? "Check-out must be after check-in."
      : !changed ? "Change a date or room type to see the new price."
      : checkingRoom ? "Checking your room choice…" : canPrice ? "Checking price…" : "Choose another date or room type.")}</p>}
    </div>
  </div>;
  const hasAlternatives = roomOptions !== null && roomOptions.some((option) => option.name !== roomType);

  return (
    <div className="customer-reservation-actions">
      <div className="customer-reservation-action-buttons">
        {!openRequest && (breakfastIncluded ? (
          <Link className="btn btn-soft" href="/account/help">Contact Front Desk about changes</Link>
        ) : (
          <button className="btn btn-soft" disabled={busy} onClick={openChange}>
            <CalendarClock size={16} aria-hidden="true" /> Change reservation
          </button>
        ))}
        <CancelReservation id={id} status={status} group={group} stay={[roomType, formatStayDate(checkIn), formatStayDate(checkOut)].join(" · ")} />
      </div>
      {breakfastIncluded && !openRequest && <p>Your booking includes breakfast. Front Desk can help change the dates or room and check whether breakfast is available for the updated stay.</p>}

      <Modal
        isOpen={changeOpen && !openRequest}
        onClose={() => setChangeOpen(false)}
        className="guest-change" size={quote ? "lg" : "xl"}
        title={quote ? "Review change" : "Change your reservation"}
        aside={quote ? undefined : livePrice}
        unsaved={changed || reason.trim() !== ""}
        showCloseButton={!busy}
        closeOnOverlayClick={!busy}
        closeOnEscape={!busy}
        footer={<div className="gc-footer">
          {error && <HavenErrorAlert title="Your change needs attention" body={error} variant="customer" />}
          <div className="prompt-actions">
            {quote ? <button type="button" className="btn btn-soft" disabled={busy} onClick={() => { editingQuote.current = true; setQuote(null); setError(""); }}>Edit</button>
              : <ModalCloseButton disabled={busy} />}
            {quote ? <button key="confirm" type="button" className="btn btn-accent" disabled={busy} onClick={handleConfirm}>
              {busy ? "Sending…" : quote.requiresReview ? "Send request" : "Confirm change"}
            </button> : <button key="review" type="button" className="btn btn-accent" disabled={busy || checkingRoom} onClick={handleReview}>
              {busy ? "Checking price…" : "Review change"} <ArrowRight size={16} aria-hidden="true" />
            </button>}
          </div>
        </div>}
      >
        {quote ? <div className="gc-stack" ref={quoteHeading} tabIndex={-1}>
          <StayComparison current={currentStay} requested={requestedStay} />
          <div className="gc-reason"><MessageSquareText size={16} aria-hidden="true" /><p>{reason.trim()}</p></div>
          <ChangePrice {...quote} nights={nights} />
          <div className="gc-status">
            {quote.requiresReview ? <Clock3 size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}
            <div>
              <strong>{quote.requiresReview ? "The hotel will review this change" : "This change happens as soon as you confirm"}</strong>
              <p>{quote.requiresReview
                ? "Your current booking stays in place until the hotel applies the change."
                : "Your payments carry over to the updated booking."}</p>
            </div>
          </div>
        </div> : <div className="gc-stack" inert={busy} onChange={() => setError("")}>
          <div className="gc-dates">
            <label>New check-in
              <input ref={checkInField} type="date" required value={newCheckIn}
                onChange={(e) => changeDates(e.target.value, newCheckOut)} />
            </label>
            <label>New check-out
              <input type="date" required value={newCheckOut} min={newCheckIn}
                onChange={(e) => changeDates(newCheckIn, e.target.value)} />
            </label>
          </div>
          <div className="gc-rooms">
            <ModalTiles legend="Room type" options={roomTypeOptions} value={newRoomType}
              onChange={value => { setNewRoomType(value); setPreview(null); setOptionsNote(""); }} disabled={roomOptions === null} />
            {dateNote && <p className="gc-status" role="status">
              {roomType}: {dateNote} {hasAlternatives ? "Choose other dates or another room type." : "Choose other dates."}
            </p>}
            {datesFit && !dateNote && (optionsNote || !hasAlternatives) && <small role="status">
              {optionsNote || (roomOptions === null ? "Checking availability…" : "No other room types available. You can still change your dates.")}
            </small>}
          </div>
          <label>Reason for change
            <textarea value={reason} maxLength={500} rows={3} required aria-required="true"
              placeholder="Tell us why you’d like to change your stay."
              onChange={(e) => setReason(e.target.value)} />
          </label>
        </div>}
      </Modal>
    </div>
  );
}
