"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Headphones, RefreshCw, Wallet } from "lucide-react";
import "./payment-journey.css";

export function PaymentRecovery({ title, detail, held = false }: { title: string; detail: string; held?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <section className="checkout-recovery" aria-label={title}>
    <Wallet size={26} aria-hidden />
    <h2>{title}</h2>
    <p>{detail}</p>
    {held && <p>After the hold expires, check availability again.</p>}
    <div>
      <button type="button" className="btn btn-accent" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
        <RefreshCw size={16} aria-hidden />{pending ? "Checking…" : "Retry checkout"}
      </button>
      <Link className="btn btn-soft" href="/account/help"><Headphones size={16} aria-hidden />Contact Front Desk</Link>
    </div>
    <Link href="/account">Return to My Stay</Link>
  </section>;
}
