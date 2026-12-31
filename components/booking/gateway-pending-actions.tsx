"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { SideSlip } from "@/components/ui/modal-parts";
import { formatStayDate } from "@/lib/format";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";

/**
 * Way out of an abandoned gateway checkout. Cancelling voids the unsettled
 * reservation and frees the room, then returns the guest to room search with
 * the same dates for a new booking. Only offered for legacy PayMongo attempts.
 */
export function GatewayPendingActions({
  reservationId,
  checkIn,
  checkOut,
  guests,
}: {
  reservationId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const dialogs = useActionDialogs();
  const lock = useRef(false);

  async function cancel() {
    if (lock.current) return;
    const confirmed = await dialogs.askConfirm({
      title: "Cancel this payment attempt?",
      message: "Cancelling releases the room. If you were charged, keep the reservation and contact Front Desk first.",
      aside: <SideSlip title="Reservation" sub={guests + (guests === 1 ? " guest" : " guests")} lines={[
        { label: "Check-in", value: formatStayDate(checkIn) },
        { label: "Check-out", value: formatStayDate(checkOut) },
      ]} />,
      confirmText: "Cancel attempt",
      cancelText: "Keep reservation",
      variant: "danger",
    });
    if (!confirmed || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetchPublic(`/api/account/reservations/${reservationId}/cancel-attempt`, {
        method: "POST",
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setError(userMessage(body.error, "Unable to cancel this payment attempt."));
        return;
      }
      const retry = `/account/find-room?${new URLSearchParams({ checkIn, checkOut, guests: String(guests) })}`;
      router.push(retry);
      router.refresh();
    } catch {
      setError("We couldn't confirm the payment cancellation. Check your reservation and payment status before trying again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="gateway-pending-actions">
      <button type="button" className="btn btn-soft" disabled={busy} onClick={() => void cancel()}>
        {busy ? "Cancelling…" : "Cancel this attempt and try again"}
      </button>
      {dialogs.view}
      {error && (
        <HavenErrorAlert title="Cancellation needs attention" body={error} variant="customer" />
      )}
    </div>
  );
}
