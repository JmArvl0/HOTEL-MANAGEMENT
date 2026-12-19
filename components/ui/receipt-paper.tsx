import type { ReactNode } from "react";
import { Check } from "lucide-react";
import Image from "next/image";
import "@/components/booking/verified-payment-receipt.css";

export function ReceiptPaper({ amount, caption, balance, stamp = "Paid", children }: {
  stamp?: string;
  amount: string;
  caption: string;
  balance: string;
  children: ReactNode;
}) {
  return (
    <section className="verified-receipt" aria-label="Verified payment receipt">
      <div className="receipt-slot" aria-hidden="true" />
      <div className="receipt-roll">
        <div className="receipt-paper">
          <div className="receipt-brand">
            <Image src="/haven-logo-small.png" width={28} height={28} alt="" unoptimized />
            HAVEN
            <span className="receipt-stamp"><Check size={15} strokeWidth={3} aria-hidden="true" /> {stamp}</span>
          </div>
          <strong className="receipt-amount">{amount}</strong>
          <span>{caption}</span>
          <div className="receipt-balance">Remaining balance <strong>{balance}</strong></div>
          {children}
        </div>
      </div>
    </section>
  );
}
