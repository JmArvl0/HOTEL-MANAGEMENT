import { ReceiptPaper } from "@/components/ui/receipt-paper";
import { formatPeso } from "@/lib/format";
import { receiptEligible } from "@/lib/receipt";
import { BookingReference } from "./booking-reference";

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
    <ReceiptPaper amount={formatPeso(receipt.amount)} balance={formatPeso(receipt.balance)}
      caption={`${receipt.full ? "Full payment" : "Deposit"} via ${receipt.wallet}`}>
      <BookingReference value={receipt.reference} />
    </ReceiptPaper>
  );
}
