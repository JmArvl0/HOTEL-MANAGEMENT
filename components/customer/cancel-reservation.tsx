"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { XCircle } from "lucide-react";
import { useCustomerToast } from "@/components/customer/customer-toast";
import { HavenErrorAlert, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { ModalAnswer, ModalNote, ModalRows } from "@/components/ui/modal-parts";
import type { CancellationPreview } from "@/lib/cancellation-preview";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";
import { cancellableRooms, roomCount } from "@/lib/group-booking";
import "./cancel-reservation.css";

export type CancelGroup = { id: string; rooms: { id: string; roomType: string; roomNumber: string | null; position: number; status: string }[] };

const REASONS = ["Plans changed", "Wrong dates", "Found another place"];

/** Cancels one reservation, or chosen rooms of a booking: check the refund, give a reason, then cancel. */
export function CancelReservation({ id, status, group = null }: { id: string; status: string; group?: CancelGroup | null }) {
  const router = useRouter();
  const notify = useCustomerToast();
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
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

    {/* One step: the refund, a reason, then the named action. */}
    <Modal
      isOpen={cancelOpen}
      onClose={() => { if (!busy) setCancelOpen(false); }}
      title={!several ? "Cancel your stay?" : together ? "Cancel your rooms?" : "Which rooms do you want to cancel?"}
      description={!several ? "Check your refund first." : together ? "These rooms share one payment, so they are cancelled together." : "Check your refund first. Rooms you don't choose stay booked."}
      footer={
        <div className="cancel-dialog-footer">
          {cancelError && <HavenErrorAlert title="Cancellation needs attention" body={cancelError} variant="customer" />}
          <div className="prompt-actions">
            <button type="button" className="btn btn-soft" disabled={busy} onClick={() => setCancelOpen(false)}>
              {several ? "Keep all rooms" : "Keep my stay"}
            </button>
            <button type="button" className="btn btn-accent danger-action"
              disabled={busy || !cancelReasonValid || preview.status === "loading"} onClick={() => void handleCancelSubmit()}>
              {busy ? "Cancelling…" : !several ? "Cancel reservation" : picked.length ? `Cancel ${roomCount(picked.length)}` : "Choose a room"}
            </button>
          </div>
        </div>
      }
    >
      <div className="modal-stack">
        {several && !together && <fieldset className="cancel-rooms">
          <legend className="sr-only">Rooms to cancel</legend>
          {open.map(room => <label key={room.id}>
            <input type="checkbox" checked={picked.includes(room.id)} disabled={busy}
              onChange={event => review(open.map(item => item.id).filter(item => item === room.id ? event.target.checked : picked.includes(item)))} />
            <b>{room.roomNumber ?? room.position}</b><span>{room.roomType}</span>
          </label>)}
          <p role="status">{!picked.length ? "Choose at least one room." : all ? "This cancels the whole booking." : `${roomCount(open.length - picked.length)} ${open.length - picked.length === 1 ? "stays" : "stay"} booked.`}</p>
        </fieldset>}
        {preview.status === "loading" && (!several || picked.length > 0) && <div role="status" aria-label="Checking your refund"><HavenSkeletonCard hasHeader /></div>}
        {preview.status === "failed" && <ModalNote tone="bad" role="alert" title={preview.error}>You can still cancel. We&apos;ll work out the fee and refund when you do. Front Desk can check them with you first.</ModalNote>}
        {preview.status === "ready" && <section className="modal-stack" aria-label="Cancellation and refund">
          <CancelAnswer data={preview.data} />
          <ModalRows rows={[
            ["You paid", formatPeso(preview.data.netPaid)],
            ["Cancellation fee", formatPeso(preview.data.feeAmount)],
            preview.data.retainedCharges > 0 && ["Transportation charges", formatPeso(preview.data.retainedCharges)],
            ["Refund", formatPeso(preview.data.eligibleAmount)],
          ]} />
        </section>}
        <div className="modal-field">
          <label htmlFor="cancel-reason">Why are you cancelling?</label>
          <div className="modal-chips" role="group" aria-label="Common reasons">
            {REASONS.map(reason => <button key={reason} type="button" disabled={busy} aria-pressed={cancelReason === reason} onClick={() => setCancelReason(reason)}>{reason}</button>)}
          </div>
          <textarea id="cancel-reason" value={cancelReason} maxLength={500} rows={2} required disabled={busy}
            placeholder="Choose a reason or write your own" onChange={(event) => setCancelReason(event.target.value)} />
        </div>
        <ModalNote tone="warn" title={`Your ${several && picked.length > 1 ? "rooms are" : "room is"} released right away`}>You can&apos;t undo this online.</ModalNote>
      </div>
    </Modal>
  </>;
}

function CancelAnswer({ data }: { data: CancellationPreview }) {
  if (data.eligibleAmount > 0) return <ModalAnswer label="You get back" value={formatPeso(data.eligibleAmount)}>
    {data.policySummary} Finance sends the refund. Follow it in Payments &amp; Folio.
  </ModalAnswer>;
  return <ModalAnswer label={data.feeAmount > 0 ? "Cancellation fee" : undefined} value={data.feeAmount > 0 ? formatPeso(data.feeAmount) : "No fee"}>
    {data.netPaid > 0 ? "No money comes back." : "You have not paid yet, so there is nothing to refund."} {data.policySummary}
  </ModalAnswer>;
}
