"use client";

import type { ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { ModalNote, ModalRows } from "@/components/ui/modal-parts";
import { formatStayDate } from "@/lib/format";
import { formatPaymentSubmittedAt, isLegacyGuestPayment, pendingPaymentLabel } from "@/lib/payment-display";
import type { RecordItem } from "@/lib/types";
import "./payment-details-dialog.css";

const text = (value: unknown) => String(value ?? "—").replaceAll("_", " ");
const sentence = (value: unknown) => {
  const valueText = text(value);
  return valueText.charAt(0).toUpperCase() + valueText.slice(1);
};
const money = (value: unknown) => new Intl.NumberFormat("en-PH", {
  style: "currency", currency: "PHP",
}).format(Number(value ?? 0));

/** Read-only detail for staff payment records. */
export default function PaymentDetailsDialog({ item, proofMeta, proof, onClose }: {
  item: RecordItem;
  proofMeta: string;
  proof?: ReactNode;
  onClose: () => void;
}) {
  const reservation = item.reservation as RecordItem | null | undefined;
  const amount = money(item.amount);
  const status = String(item.status ?? "");
  const pending = status === "pending_verification";
  const stayPayment = item.purpose === "stay_payment";
  const gateway = ["gateway_paymongo", "gateway_xendit"].includes(String(item.method));
  const expected = Number(reservation?.deposit_required ?? 0);
  const difference = expected ? Number(item.amount ?? 0) - expected : 0;
  const tone = status === "paid" ? "ok" as const : pending ? "warn" as const : ["rejected", "failed"].includes(status) ? "bad" as const : undefined;
  const method = ["gcash", "manual_gcash"].includes(String(item.method).toLowerCase()) ? "GCash" : gateway ? (item.method === "gateway_xendit" ? "Xendit sandbox" : "Online payment (PayMongo)") : sentence(item.method);
  const checkIn = reservation?.check_in, checkOut = reservation?.check_out;

  return <Modal isOpen onClose={onClose} title="Payment details"
    description={[reservation?.guest_name, reservation?.confirmation_number ?? item.reservation_id].filter(Boolean).map(text).join(", ")}
    aside={<>
      <h3>{pendingPaymentLabel(item.status, item.method) ?? sentence(item.status)}</h3>
      <p className="modal-aside-value">{amount}</p>
      <p data-tone={tone === "bad" ? undefined : tone}>{method}, {formatPaymentSubmittedAt(item.submitted_at)}</p>
    </>}
    footer={<button type="button" className="btn btn-accent" onClick={onClose}>Done</button>}>
    <div className="modal-stack">
      {!stayPayment && difference !== 0 && <ModalNote title={`${money(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than the deposit`} tone="warn">The deposit for this stay is {money(expected)}.</ModalNote>}
      {pending && isLegacyGuestPayment(item.method) && <ModalNote>Manual payment review has closed. This submission is kept in the payment record.</ModalNote>}
      {pending && item.method === "gateway_xendit" && <ModalNote>Xendit confirms payments automatically after settlement.</ModalNote>}
      <ModalRows rows={[
        ["For", item.purpose === "reservation_deposit" || !item.purpose ? "Reservation deposit" : sentence(item.purpose)],
        reservation?.room_type && ["Room", text(reservation.room_type)],
        checkIn && checkOut && ["Stay", `${formatStayDate(String(checkIn))} to ${formatStayDate(String(checkOut))}`],
        reservation?.status && ["Reservation", <span key="status" className="modal-tag" data-tone={reservation.status === "cancelled" ? "bad" : undefined}>{sentence(reservation.status)}</span>],
        ["Reference", text(item.reference)],
        ["Proof of payment", proofMeta || "None sent"],
      ]} />
      {proof && <div className="payment-proof">{proof}</div>}
    </div>
  </Modal>;
}
