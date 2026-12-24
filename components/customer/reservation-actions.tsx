"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useEffect, useRef, useState } from "react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarClock, MessageSquareText } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { HavenSelect } from "@/components/ui/haven-select";
import { CancelReservation, type CancelGroup } from "@/components/customer/cancel-reservation";
import { formatPeso, formatStayDate } from "@/lib/format";
import { useCustomerToast } from "@/components/customer/customer-toast";

export interface OpenChangeRequest {
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  requestedRoomType: string | null;
  reason: string;
}

/** What the hotel worked out for the chosen dates and room type. Nothing has changed yet. */
interface ChangeQuote { currentTotal: number; total: number; difference: number; requiresReview: boolean }

export function ReservationActions({
  id,
  status,
  checkIn,
  checkOut,
  roomType,
  openRequest,
  breakfastIncluded = false,
  group = null,
}: {
  id: string;
  status: string;
  checkIn: string;
  checkOut: string;
  roomType: string;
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
  const quoteHeading = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const idempotencyKey = useRef("");

  function openChange() {
    setNewCheckIn(checkIn);
    setNewCheckOut(checkOut);
    setNewRoomType(roomType);
    setReason("");
    setError("");
    setRoomOptions(null);
    setOptionsNote("");
    setDateNote("");
    setQuote(null);
    idempotencyKey.current = crypto.randomUUID();
    setChangeOpen(true);
  }

  // Room-type options come from the authoritative inventory for the chosen
  // dates — never a hardcoded list, never fabricated counts.
  useEffect(() => {
    if (!changeOpen) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newCheckIn) || !/^\d{4}-\d{2}-\d{2}$/.test(newCheckOut)) return;
    const timer = window.setTimeout(() => {
      setOptionsNote("");
      fetchPublic(`/api/account/reservations/${id}/room-options?checkIn=${newCheckIn}&checkOut=${newCheckOut}`, { cache: "no-store" })
        .then((res) => readResponse(res))
        .then((body) => {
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
            if (!options.some((option) => option.name === newRoomType && option.availableUnits > 0) && newRoomType !== roomType) {
              setNewRoomType(roomType);
            }
          } else {
            setOptionsNote("Room availability could not be loaded — your current room type is kept.");
            setRoomOptions([{ name: roomType, availableUnits: 0 }]);
          }
        })
        .catch(() => {
          setOptionsNote("Room availability could not be loaded — your current room type is kept.");
          setRoomOptions([{ name: roomType, availableUnits: 0 }]);
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [changeOpen, id, newCheckIn, newCheckOut, roomType, newRoomType]);

  useEffect(() => { if (quote) quoteHeading.current?.focus(); }, [quote]);

  if (!["pending", "confirmed"].includes(status)) return null;

  const changeUrl = `/api/account/reservations/${id}/change-request`;

  async function loadQuote() {
    const query = new URLSearchParams({ checkIn: newCheckIn, checkOut: newCheckOut, roomType: newRoomType });
    const response = await fetchPublic(`${changeUrl}?${query}`, { cache: "no-store" });
    const body = await readResponse(response);
    if (response.ok) setQuote(body.data);
    else { setQuote(null); setError(userMessage(body.error, "We couldn't work out the new price. Please try again.")); }
  }

  async function handleReview() {
    // Synchronous ref guard: React state hasn't flushed on a fast
    // double-click, so `busy` alone cannot stop the second request.
    if (submitting.current) return;
    const trimmedReason = reason.trim();
    if (newCheckOut <= newCheckIn) {
      setError("Check-out must be after check-in.");
      return;
    }
    if (trimmedReason.length < 3) {
      setError("Tell us why you'd like to make this change (at least 3 characters).");
      return;
    }
    if (newCheckIn === checkIn && newCheckOut === checkOut && newRoomType === roomType) {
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
      setError("We couldn't work out the new price. Please try again.");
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
        if (body.code === "CHANGE_PREVIEW_MOVED") await loadQuote();
        setError(userMessage(body.error, "Unable to change the reservation."));
        return;
      }
      setChangeOpen(false);
      setReason("");
      if (body.data?.status === "executed") {
        notify({
          title: "Reservation updated",
          detail: `New total: ${formatPeso(body.data.calculatedTotal)}.`,
          tone: "success",
        });
      } else {
        notify({
          title: "Change request submitted",
          detail: "Your reservation change is now under review. We'll notify you when there is an update.",
          tone: "success",
        });
      }
      router.refresh();
    } catch {
      setError("We couldn't confirm your change. Check your reservation before trying again.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const roomTypeOptions = (roomOptions ?? [{ name: roomType, availableUnits: 0 }]).map((option) => ({
    value: option.name,
    label:
      option.name === roomType
        ? "Keep current room type"
        : option.availableUnits === 1
          ? `${option.name} — 1 available`
          : `${option.name} — ${option.availableUnits} available`,
  }));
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
        <CancelReservation id={id} status={status} group={group} />
      </div>
      {breakfastIncluded && !openRequest && <p>Your booking includes breakfast. Front Desk can help change the dates or room and check whether breakfast is available for the updated stay.</p>}

      {/* Change Request — one complete modal */}
      <Modal
        isOpen={changeOpen}
        onClose={() => setChangeOpen(false)}
        className="customer-change-dialog guest-task-panel"
        title={quote ? "Check your change" : "Change your reservation"}
        description={quote ? "Nothing has changed yet." : "Choose new dates or another room type. You'll see the new price before anything changes."}
        size="md"
        headerVariant="branded"
        footer={
          <div className="prompt-actions">
            <button type="button" className="btn btn-soft" disabled={busy} onClick={() => { if (quote) { setQuote(null); setError(""); } else setChangeOpen(false); }}>
              {quote ? "Back" : "Close"}
            </button>
            <button type="button" className="btn btn-accent" disabled={busy} onClick={quote ? handleConfirm : handleReview}>
              {!quote ? (busy ? "Checking price…" : "Review change")
                : busy ? "Sending…" : quote.requiresReview ? "Send request" : "Confirm change"}
            </button>
          </div>
        }
      >
        {quote ? <section className="change-quote" aria-labelledby="change-quote-title">
          <h3 id="change-quote-title" ref={quoteHeading} tabIndex={-1}>
            {quote.requiresReview ? "The hotel will review this change" : "This change happens as soon as you confirm"}
          </h3>
          <dl>
            {(newCheckIn !== checkIn || newCheckOut !== checkOut) && <div><dt>Dates</dt><dd>
              <span>{formatStayDate(checkIn)} – {formatStayDate(checkOut)}</span>
              <strong>{formatStayDate(newCheckIn)} – {formatStayDate(newCheckOut)}</strong>
            </dd></div>}
            {newRoomType !== roomType && <div><dt>Room type</dt><dd><span>{roomType}</span><strong>{newRoomType}</strong></dd></div>}
            <div><dt>Current total</dt><dd>{formatPeso(quote.currentTotal)}</dd></div>
            <div><dt>New total</dt><dd><strong>{formatPeso(quote.total)}</strong></dd></div>
            <div><dt>Difference</dt><dd><strong>{quote.difference === 0 ? "No change"
              : `${formatPeso(Math.abs(quote.difference))} ${quote.difference > 0 ? "more" : "less"}`}</strong></dd></div>
          </dl>
          <p>{quote.requiresReview
            ? "Your booking stays the same until the hotel approves. We'll notify you of the answer."
            : "Payments you already made stay on your booking, and your balance will follow the new total."}</p>
          {error && <HavenErrorAlert title="Your change needs attention" body={error} variant="customer" />}
        </section> : <div className="change-form-fields">
          <p className="change-stay-summary">
            Current stay: {formatStayDate(checkIn)} – {formatStayDate(checkOut)} · {roomType}
          </p>
          <div className="prompt-field">
            <label htmlFor="change-checkin" className="prompt-label">New check-in <span aria-hidden="true">*</span></label>
            <input
              id="change-checkin"
              type="date"
              className="prompt-input change-date-input"
              value={newCheckIn}
              onChange={(e) => { setNewCheckIn(e.target.value); setDateNote(""); }}
            />
          </div>
          <div className="prompt-field">
            <label htmlFor="change-checkout" className="prompt-label">New check-out <span aria-hidden="true">*</span></label>
            <input
              id="change-checkout"
              type="date"
              className="prompt-input change-date-input"
              value={newCheckOut}
              min={newCheckIn}
              onChange={(e) => { setNewCheckOut(e.target.value); setDateNote(""); }}
            />
          </div>
          {dateNote && <p className="change-rule-note" role="status">
            <strong>{roomType}:</strong> {dateNote} {hasAlternatives ? "Choose other dates or another room type." : "Choose other dates."}
          </p>}
          <div className="prompt-field">
            <label htmlFor="change-roomtype" className="prompt-label">Room type</label>
            <HavenSelect
              id="change-roomtype"
              ariaLabel="Room type"
              value={newRoomType}
              onChange={setNewRoomType}
              options={roomTypeOptions}
              disabled={roomOptions === null && optionsNote === ""}
            />
            {optionsNote ? (
              <small className="change-field-note">{optionsNote}</small>
            ) : roomOptions === null ? (
              <small className="change-field-note" role="status">Checking availability for your dates…</small>
            ) : hasAlternatives ? (
              <small className="change-field-note">Only room types with availability for your dates are listed.</small>
            ) : (
              <small className="change-field-note" role="status">No alternative room types are available for these dates. You can still change your dates and keep your current room type.</small>
            )}
          </div>
          <div className="prompt-field">
            <label htmlFor="change-reason" className="prompt-label">
              <MessageSquareText size={13} aria-hidden="true" /> Reason for change <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="change-reason"
              className="prompt-input change-reason-input"
              value={reason}
              maxLength={500}
              rows={4}
              required
              aria-required="true"
              placeholder="Tell us why you'd like to make this change."
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          {error && <HavenErrorAlert title="Your change needs attention" body={error} variant="customer" />}
        </div>}
      </Modal>
    </div>
  );
}
