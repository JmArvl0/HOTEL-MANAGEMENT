"use client";

import type { ReactNode } from "react";
import { displayAmount, hasSeparateBalance, isBookingPayment, paymentCase, paymentState, PaymentStatus } from "@/components/payments/payment-recovery-desk";
import { Modal } from "@/components/ui/Modal";
import { ModalNote, ModalRows } from "@/components/ui/modal-parts";
import { deskMoney as money, folioAmount, TenderIcon } from "@/components/front-desk/desk-finance";
import { formatStayDate } from "@/lib/format";
import { formatPaymentSubmittedAt, isLegacyGuestPayment, pendingPaymentLabel } from "@/lib/payment-display";
import type { RecordItem } from "@/lib/types";
import "./payment-details-dialog.css";

const text = (value: unknown) => String(value ?? "—").replaceAll("_", " ");
const sentence = (value: unknown) => {
  const valueText = text(value);
  return valueText.charAt(0).toUpperCase() + valueText.slice(1);
};
/** Read-only detail for staff payment records. */
export default function PaymentDetailsDialog({ item, stay, proofMeta, proof, onClose }: {
  item: RecordItem;
  stay?: RecordItem;
  proofMeta?: string;
  proof?: ReactNode;
  onClose: () => void;
}) {
  const reservation = stay ?? (item.reservation as RecordItem | null | undefined);
  const online = isBookingPayment(item) ? paymentCase(item, reservation) : null;
  const amount = online ? displayAmount(online.amount) : money(item.amount);
  const status = String(item.status ?? "");
  const pending = status === "pending_verification";
  const deposit = item.purpose === "reservation_deposit" || !item.purpose;
  const gateway = ["gateway_paymongo", "gateway_xendit"].includes(String(item.method));
  const expected = folioAmount(reservation?.deposit_required);
  const received = folioAmount(item.amount);
  const difference = expected && received !== null ? (Math.round(received * 100) - Math.round(expected * 100)) / 100 : 0;
  const tone = status === "paid" ? "ok" as const : pending ? "warn" as const : ["rejected", "failed"].includes(status) ? "bad" as const : undefined;
  const method = ["gcash", "manual_gcash"].includes(String(item.method).toLowerCase()) ? "GCash" : gateway ? (item.method === "gateway_xendit" ? "Xendit sandbox" : "Online payment (PayMongo)") : sentence(item.method);
  const checkIn = reservation?.check_in, checkOut = reservation?.check_out;

  return <Modal isOpen onClose={onClose} title="Payment details" className="desk-sheet desk-transaction"
    description={[reservation?.guest_name, reservation?.confirmation_number ?? item.reservation_id].filter(Boolean).map(text).join(", ")}
    footer={<button type="button" className="btn btn-accent" onClick={onClose}>Done</button>}>
    <div className="modal-stack">
      <div className="desk-proof-heading">
        <strong>{amount}</strong>
        {online ? <PaymentStatus row={online} /> : <span className="modal-tag" data-tone={tone}>{pendingPaymentLabel(item.status, item.method) ?? sentence(item.status)}</span>}
        <span><TenderIcon method={String(item.method)} /> {method}, {formatPaymentSubmittedAt(item.submitted_at ?? item.verified_at ?? item.created_at)}</span>
      </div>
      {deposit && !gateway && difference !== 0 && <ModalNote title={`${money(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than the deposit`} tone="warn">The deposit for this stay is {money(expected)}.</ModalNote>}
      {pending && isLegacyGuestPayment(item.method) && <ModalNote>Manual payment review has closed. This submission is kept in the payment record.</ModalNote>}
      {online && !isLegacyGuestPayment(item.method) && <ModalNote>{paymentState(online).advice}</ModalNote>}
      <ModalRows rows={[
        ["For", item.purpose === "reservation_deposit" || !item.purpose ? "Reservation deposit" : sentence(item.purpose)],
        reservation?.room_type && ["Room", text(reservation.room_type)],
        checkIn && checkOut && ["Stay", `${formatStayDate(String(checkIn))} to ${formatStayDate(String(checkOut))}`],
        reservation?.status && ["Reservation", <span key="status" className="modal-tag" data-tone={reservation.status === "cancelled" ? "bad" : undefined}>{sentence(reservation.status)}</span>],
        online && hasSeparateBalance(online) && ["Checkout including balance", displayAmount(online.checkoutAmount)],
        online?.channel && ["Wallet", online.channel === "PAYMAYA" ? "Maya" : online.channel === "GCASH" ? "GCash" : online.channel],
        ["Reference", item.reference ? String(item.reference) : "—"],
        item.decision_reason && ["Reason", text(item.decision_reason)],
        proofMeta !== undefined && ["Proof of payment", proofMeta || "None sent"],
      ]} />
      {proof && <div className="payment-proof">{proof}</div>}
    </div>
  </Modal>;
}
