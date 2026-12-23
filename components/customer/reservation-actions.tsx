"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useEffect, useRef, useState } from "react";
import { HavenErrorAlert, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarClock, MessageSquareText } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { HavenSelect } from "@/components/ui/haven-select";
import { CancelReservation, type CancelGroup } from "@/components/customer/cancel-reservation";
import { useCustomerToast } from "@/components/customer/customer-toast";

export interface OpenChangeRequest {
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  requestedRoomType: string | null;
  reason: string;
}

const formatStayDate = (value: string) =>
  new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${value}T00:00:00Z`)
  );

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

  if (!["pending", "confirmed"].includes(status)) return null;

  async function handleChangeSubmit() {
    // Synchronous ref guard: React state hasn't flushed on a fast
    // double-click, so `busy` alone cannot stop the second POST.
    if (submitting.current) return;
    const trimmedReason = reason.trim();
    if (newCheckOut <= newCheckIn) {
      setError("Check-out must be after check-in.");
      return;
    }
    if (trimmedReason.length < 3) {
      setError("Tell us why you'd like to make this change (at least 3 characters) — staff need the context to review it.");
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
      const response = await fetchPublic(`/api/account/reservations/${id}/change-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkIn: newCheckIn,
          checkOut: newCheckOut,
          roomType: newRoomType,
          reason: trimmedReason,
          idempotencyKey: idempotencyKey.current,
        }),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setError(userMessage(body.error, "Unable to request changes."));
        return;
      }
      setChangeOpen(false);
      setReason("");
      if (body.data?.status === "executed") {
        notify({
          title: "Reservation updated",
          detail: `New total: PHP ${Number(body.data.calculatedTotal).toLocaleString("en-PH")}.`,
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
      setError("We couldn't confirm your change request. Check your reservation and request status before trying again.");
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
            <CalendarClock size={16} aria-hidden="true" /> Request a change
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
        title="Request a reservation change"
        description="Choose the changes you'd like us to review."
        size="md"
        headerVariant="branded"
        footer={
          <div className="prompt-actions">
            <button type="button" className="btn btn-soft" disabled={busy} onClick={() => setChangeOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-accent" disabled={busy} onClick={handleChangeSubmit}>
              {busy ? "Submitting…" : "Submit change request"}
            </button>
          </div>
        }
      >
        <div className="change-form-fields">
          <p className="change-stay-summary">
            Current stay: {formatStayDate(checkIn)} – {formatStayDate(checkOut)} · {roomType}
          </p>
          <div className="prompt-field">
            <label htmlFor="change-checkin" className="prompt-label">Requested check-in <span aria-hidden="true">*</span></label>
            <input
              id="change-checkin"
              type="date"
              className="prompt-input change-date-input"
              value={newCheckIn}
              onChange={(e) => { setNewCheckIn(e.target.value); setDateNote(""); }}
            />
          </div>
          <div className="prompt-field">
            <label htmlFor="change-checkout" className="prompt-label">Requested check-out <span aria-hidden="true">*</span></label>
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
            <label htmlFor="change-roomtype" className="prompt-label">Requested room type</label>
            <HavenSelect
              id="change-roomtype"
              ariaLabel="Requested room type"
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
          {error && <HavenErrorAlert title="Change request needs attention" body={error} variant="customer" />}
        </div>
      </Modal>
    </div>
  );
}
