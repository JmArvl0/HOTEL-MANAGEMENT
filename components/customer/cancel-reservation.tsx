"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { XCircle } from "lucide-react";
import { useCustomerToast } from "@/components/customer/customer-toast";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";
import { ModalNote } from "@/components/ui/modal-parts";
import { CancellationRooms, SettlementPreview, type DeskPreview } from "@/components/reservations/cancellation-desk";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { cancellableRooms, roomCount } from "@/lib/group-booking";
import styles from "@/components/reservations/cancellation-desk.module.css";

export type CancelGroup = { id: string; rooms: { id: string; roomType: string; roomNumber: string | null; position: number; status: string }[] };

const REASONS = ["Plans changed", "Wrong dates", "Found another place"];

/** Cancels one reservation, or chosen rooms of a booking: check the refund, give a reason, then cancel. */
export function CancelReservation({ id, status, group = null, stay }: { stay?: string; id: string; status: string; group?: CancelGroup | null }) {
  const router = useRouter();
  const notify = useCustomerToast();
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [preview, setPreview] = useState<
    { status: "loading" } | { status: "ready"; data: DeskPreview } | { status: "failed"; error: string }
  >({ status: "loading" });
  const cancelling = useRef(false);
  // Only the newest choice of rooms may show its refund.
  const asked = useRef(0);

  const cancelReasonValid = cancelReason.trim().length >= 3;
  const open = group ? cancellableRooms(group.rooms) : [];
  const several = group && open.length > 1 ? group : null;
  // Unpaid rooms booked together share one payment, so they are cancelled together.
  const together = Boolean(several) && (status !== "confirmed" || open.some(room => room.status !== "confirmed"));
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
        : { status: "ready", data: body.data as DeskPreview }))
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

    <Modal isOpen={cancelOpen} onClose={() => { if (!busy) setCancelOpen(false); }} size="xl"
      title={!several ? "Cancel your stay?" : together ? "Cancel your rooms?" : "Which rooms do you want to cancel?"}
      description={stay}
      footer={<div className={styles.footer}>
        {cancelError && <HavenErrorAlert title="Cancellation needs attention" body={cancelError} variant="customer" />}
        <div className={styles.buttons}>
          <button type="button" className="btn btn-soft" disabled={busy} onClick={() => setCancelOpen(false)}>
            {several ? "Keep all rooms" : "Keep my stay"}
          </button>
          <button type="button" className="btn btn-accent danger-action"
            disabled={busy || !cancelReasonValid || preview.status === "loading"} onClick={() => void handleCancelSubmit()}>
            {busy ? "Cancelling…" : !several ? "Cancel reservation" : picked.length ? `Cancel ${roomCount(picked.length)}` : "Choose a room"}
          </button>
        </div>
      </div>}>
      <div className={styles.desk}>
        <div className={styles.summary}>
          {several && <CancellationRooms rooms={open} picked={picked} onPick={review} together={together} locked={busy}
            preview={preview.status === "ready" ? preview.data : undefined}/>}
          {preview.status === "ready" ? <SettlementPreview data={preview.data} guest/>
            : preview.status === "failed" ? <ModalNote tone="bad" role="alert" title={preview.error}>
              You can still cancel. We&apos;ll work out the fee and refund when you do. <button type="button" className="btn btn-soft" disabled={busy} onClick={() => review(picked)}>Retry</button>
            </ModalNote> : (!several || picked.length > 0) && <p role="status" aria-label="Checking your refund">Checking your refund…</p>}
        </div>
        <div className={styles.fields}>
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
      </div>
    </Modal>
  </>;
}
