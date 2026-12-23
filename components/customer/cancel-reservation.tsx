"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { XCircle } from "lucide-react";
import { useCustomerToast } from "@/components/customer/customer-toast";
import { HavenErrorAlert, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import type { CancellationPreview } from "@/lib/cancellation-preview";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";
import { cancellableRooms, roomCount } from "@/lib/group-booking";
import "./cancel-reservation.css";

export type CancelGroup = { id: string; rooms: { id: string; roomType: string; roomNumber: string | null; position: number; status: string }[] };

/** Cancels one reservation, or chosen rooms of a booking: review the refund, give a reason, then confirm. */
export function CancelReservation({ id, status, group = null }: { id: string; status: string; group?: CancelGroup | null }) {
  const router = useRouter();
  const notify = useCustomerToast();
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [preview, setPreview] = useState<
    { status: "loading" } | { status: "ready"; data: CancellationPreview } | { status: "failed"; error: string }
  >({ status: "loading" });
  const cancelling = useRef(false);
  // Only the newest choice of rooms may show its refund.
  const asked = useRef(0);

  const cancelReasonValid = cancelReason.trim().length >= 3;
  const open = group ? cancellableRooms(group.rooms) : [];
  const several = group && open.length > 1 ? group : null;
  // Unpaid rooms booked together share one payment, so they are cancelled together.
  const together = Boolean(several) && status !== "confirmed";
  const all = picked.length === open.length;
  const roomsText = several ? `${all ? "all " : ""}${roomCount(picked.length)}` : null;
  const path = several ? `/api/account/booking-groups/${several.id}/cancel` : `/api/account/reservations/${id}/cancel`;

  function review(rooms: string[]) {
    const request = ++asked.current;
    const show = (next: typeof preview) => { if (request === asked.current) setPreview(next); };
    setPicked(rooms);
    setPreview({ status: "loading" });
    if (several && !rooms.length) return;
    fetchPublic(several ? `${path}?${new URLSearchParams(rooms.map(room => ["room", room]))}` : path, { cache: "no-store" })
      .then((response) => readResponse(response).then((body) => ({ response, body })))
      .then(({ response, body }) => show(!response.ok || !body?.data
        ? { status: "failed", error: body?.error ?? "Refund eligibility could not be loaded." }
        : { status: "ready", data: body.data as CancellationPreview }))
      .catch(() => show({ status: "failed", error: "Refund eligibility could not be loaded. Check your connection." }));
  }

  function openCancel() {
    setCancelReason("");
    setCancelError("");
    setCancelConfirmOpen(false);
    setCancelOpen(true);
    review(together ? open.map(room => room.id) : several ? [id] : []);
  }

  async function handleCancelSubmit() {
    // Synchronous ref guard: React state hasn't flushed on a fast
    // double-click, so `busy` alone cannot stop the second POST.
    // The RPC itself is idempotent, so a retry still cannot duplicate
    // the cancellation or its refund.
    if (cancelling.current) return;
    const trimmedReason = cancelReason.trim();
    if (trimmedReason.length < 3) {
      setCancelError("Tell us why you're cancelling (at least 3 characters).");
      return;
    }
    cancelling.current = true;
    setBusy(true);
    setCancelError("");
    try {
      const response = await fetchPublic(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: several ? JSON.stringify({ reason: trimmedReason, rooms: picked }) : JSON.stringify({ reason: trimmedReason }),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        setCancelError(userMessage(body.error, "Unable to cancel."));
        return;
      }
      const refund = Number(body.data?.eligible_refund ?? 0);
      notify({
        title: several ? `${roomCount(picked.length)} cancelled` : "Reservation cancelled",
        detail: `${!several ? "Your reservation has been cancelled." : all ? "Your whole booking has been cancelled." : "Your other rooms stay booked."} ${refund > 0
          ? "Your eligible refund has been sent to Finance for processing."
          : "No refund is due under the applicable cancellation policy."}`,
        tone: "success",
      });
      setCancelOpen(false);
      setCancelReason("");
      router.refresh();
    } catch {
      setCancelError("We couldn't confirm the cancellation. Check My reservations before trying again.");
    } finally {
      cancelling.current = false;
      setBusy(false);
    }
  }

  return <>
    <button className="btn btn-soft manage-cancel" disabled={busy} onClick={openCancel}>
      <XCircle size={16} aria-hidden="true" /> {together ? `Cancel all ${roomCount(open.length)}` : several ? "Cancel one or more rooms" : "Cancel reservation"}
    </button>

    {/* Cancellation review: consequences and required reason before the final confirmation. */}
    <Modal
      isOpen={cancelOpen && !cancelConfirmOpen}
      onClose={() => { if (!busy) setCancelOpen(false); }}
      title={several ? together ? "Cancel your rooms" : "Which rooms do you want to cancel?" : "Cancel Reservation"}
      description={several ? "Before you cancel, review what will happen to these rooms." : "Before you cancel — review what will happen to this reservation."}
      size="lg"
      headerVariant="branded"
      footer={
        <div className="cancel-dialog-footer">
          {cancelError && <HavenErrorAlert title="Cancellation needs attention" body={cancelError} variant="customer" />}
          <div className="prompt-actions">
            <button type="button" className="btn btn-soft" disabled={busy} onClick={() => setCancelOpen(false)}>
              {several ? "Keep all rooms" : "Keep reservation"}
            </button>
            <button
              type="button"
              className="btn btn-accent danger-action"
              disabled={busy || !cancelReasonValid || preview.status === "loading"}
              onClick={() => setCancelConfirmOpen(true)}
            >
              {several && !picked.length ? "Choose a room" : "Continue to cancellation"}
            </button>
          </div>
        </div>
      }
    >
      <div className="cancel-consequence">
        {several && !together && <fieldset className="cancel-rooms">
          <legend className="sr-only">Rooms to cancel</legend>
          {open.map(room => <label key={room.id}>
            <input type="checkbox" checked={picked.includes(room.id)} disabled={busy}
              onChange={event => review(open.map(item => item.id).filter(item => item === room.id ? event.target.checked : picked.includes(item)))} />
            <b>{room.roomNumber ?? room.position}</b><span>{room.roomType}</span>
          </label>)}
          <p role="status">{!picked.length ? "Choose at least one room." : all ? "This cancels the whole booking." : `${roomCount(open.length - picked.length)} ${open.length - picked.length === 1 ? "stays" : "stay"} booked.`}</p>
        </fieldset>}
        {preview.status === "loading" && (!several || picked.length > 0) && <div role="status" aria-label="Calculating your refund eligibility"><HavenSkeletonCard hasHeader /></div>}
        {preview.status === "failed" && (
          <p className="booking-error" role="alert">
            {preview.error} Contact Front Desk if you would like to review the refund details before confirming cancellation.
          </p>
        )}
        {preview.status === "ready" && (
          <section className="cancel-consequence-panel" aria-label="Cancellation and refund">
            <h3>Cancellation &amp; refund</h3>
            <dl>
              <div>
                <dt>Reservation status</dt>
                <dd>{!several ? "This reservation will be cancelled." : all ? `${roomCount(picked.length)} will be cancelled.` : `${roomCount(picked.length)} will be cancelled. Your other rooms stay booked.`}</dd>
              </div>
              <div>
                <dt>Deposit refund policy</dt>
                <dd>
                  {preview.data.eligibility === "full" && "Full refund under your booking policy."}
                  {preview.data.eligibility === "partial" && "Partial refund under your booking policy."}
                  {preview.data.eligibility === "none" && (preview.data.depositPaid > 0 ? "Deposit applied to the cancellation fee." : "No settled deposit to apply.")}
                </dd>
              </div>
              <div>
                <dt>Settled payments</dt>
                <dd>{formatPeso(preview.data.netPaid)}</dd>
              </div>
              <div>
                <dt>Cancellation fee</dt>
                <dd>{formatPeso(preview.data.feeAmount)}</dd>
              </div>
              {preview.data.retainedCharges > 0 && <div>
                <dt>Existing transportation charges</dt>
                <dd>{formatPeso(preview.data.retainedCharges)}</dd>
              </div>}
              <div>
                <dt>Estimated eligible refund</dt>
                <dd>{formatPeso(preview.data.eligibleAmount)}</dd>
              </div>
              <div>
                <dt>Refund processing</dt>
                <dd>Eligible refunds are processed by Finance and can be tracked in Payments &amp; Folio.</dd>
              </div>
            </dl>
            <p className="summary-note">{preview.data.policySummary}</p>
          </section>
        )}
        <div className="prompt-field">
          <label htmlFor="cancel-reason" className="prompt-label">
            Reason for cancellation <span aria-hidden="true">*</span>
          </label>
          <textarea
            id="cancel-reason"
            className="prompt-input"
            value={cancelReason}
            maxLength={500}
            rows={4}
            required
            aria-required="true"
            placeholder="Tell us why you're cancelling this reservation."
            onChange={(event) => setCancelReason(event.target.value)}
          />
        </div>
      </div>
    </Modal>

    <ConfirmDialog
      isOpen={cancelConfirmOpen}
      onClose={() => setCancelConfirmOpen(false)}
      onConfirm={handleCancelSubmit}
      title="Confirm cancellation"
      message={
        preview.status === "ready"
          ? `Are you sure you want to cancel ${roomsText ?? "this reservation"}? Cancellation fee: ${formatPeso(preview.data.feeAmount)}. Estimated eligible refund: ${formatPeso(preview.data.eligibleAmount)}. This action cannot be undone online.`
          : `Are you sure you want to cancel ${roomsText ?? "this reservation"}? This action cannot be undone online. The final fee and refund will be recalculated before cancellation.`
      }
      confirmText={several ? `Yes, cancel ${roomCount(picked.length)}` : "Yes, cancel reservation"}
      cancelText="Go back"
      variant="danger"
      loading={busy}
      disabled={!cancelReasonValid}
      headerVariant="branded"
    />
  </>;
}
