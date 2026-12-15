import { Check } from "lucide-react";
import Image from "next/image";
import { formatPeso } from "@/lib/format";
import { receiptEligible } from "@/lib/receipt";
import { BookingReference } from "./booking-reference";
import "./verified-payment-receipt.css";

type CheckoutPayment = {
  purpose: string;
  status: string;
  method: string;
  verified_at: string | null;
  amount: number | string;
  gateway_checkout_amount: number | string | null;
  gateway_channel: string | null;
};

export function verifiedReceipt({
  confirmed, reviewClear, payment, reference, balance, stayTotal,
}: {
  confirmed: boolean;
  reviewClear: boolean;
  payment: CheckoutPayment | null;
  reference: string | null;
  balance: number;
  stayTotal: number;
}) {
  if (!confirmed || !reviewClear || !reference || payment?.method !== "gateway_xendit" ||
      payment.purpose !== "reservation_deposit" || !receiptEligible(payment) || !payment.verified_at) return null;

  // A full wallet charge is split between the deposit and a stay-payment row.
  // Older deposit-only sessions have no separate checkout amount.
  const amount = Number(payment.gateway_checkout_amount ?? payment.amount);
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(balance)) return null;
  const wallet = payment.gateway_channel === "GCASH" ? "GCash"
    : payment.gateway_channel === "PAYMAYA" ? "Maya" : "Xendit";
  const full = amount > Number(payment.amount) || amount === stayTotal;
  return { amount, wallet, full, balance, reference };
}

export function VerifiedPaymentReceipt({ receipt }: {
  receipt: NonNullable<ReturnType<typeof verifiedReceipt>>;
}) {
  return (
    <section className="verified-receipt" aria-label="Verified payment receipt">
      <div className="receipt-slot" aria-hidden="true" />
      <div className="receipt-roll">
        <div className="receipt-paper">
          <div className="receipt-brand">
            <Image src="/haven-logo-small.png" width={28} height={28} alt="" unoptimized />
            HAVEN
            <span className="receipt-stamp"><Check size={15} strokeWidth={3} aria-hidden="true" /> Paid</span>
          </div>
          <strong className="receipt-amount">{formatPeso(receipt.amount)}</strong>
          <span>{receipt.full ? "Full payment" : "Deposit"} via {receipt.wallet}</span>
          <div className="receipt-balance">Remaining balance <strong>{formatPeso(receipt.balance)}</strong></div>
          <BookingReference value={receipt.reference} />
        </div>
      </div>
    </section>
  );
}
